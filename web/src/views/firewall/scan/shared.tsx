import { useQuery } from '@tanstack/react-query'
import { Flex, Tag, Tooltip } from 'antd'
import dayjs, { type ConfigType } from 'dayjs'

import firewall from '@/api/panel/firewall'
import type { DataTableColumn } from '@/components/system/DataTable'
import RowActions from '@/components/system/RowActions'
import { useResponsive } from '@/hooks/useResponsive'
import { ipFamily } from '@/utils/common'
import { countryName } from '@/utils/country'
import { message } from '@/utils/feedback'
import { $gettext, $pgettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import { statusKey } from '../shared'

export interface DateRange {
  start: string
  end: string
}

export interface EventFilters {
  ip: string
  port: number | null
  location: string
}

export type OnFilter = (patch: Partial<EventFilters>) => void

export const emptyFilters: EventFilters = { ip: '', port: null, location: '' }

export const formatDate = (date: ConfigType) => dayjs(date).format('YYYY-MM-DD')

const ipRulesKey = ['firewall', 'ipRules']

/** 已有入站阻止规则的 IP */
function useBlockedIPs() {
  const { data: status } = useQuery({
    queryKey: statusKey,
    queryFn: () => muteAlert(() => firewall.status()),
  })
  const { data: rules } = useQuery({
    queryKey: [...ipRulesKey, 1, 10000],
    queryFn: () => muteAlert(() => firewall.ipRules(1, 10000)),
    enabled: !!status?.running,
  })
  const blocked = (rules?.items ?? []).filter(
    ({ direction, strategy }: any) => direction === 'in' && ['drop', 'reject'].includes(strategy),
  )
  return new Set<string>(blocked.map(({ address }: any) => address))
}

const handleBlock = async (ip: string) => {
  await firewall.createIpRule({
    family: ipFamily(ip),
    protocol: 'tcp/udp',
    address: ip,
    strategy: 'drop',
    direction: 'in',
  })
  await queryClient.invalidateQueries({ queryKey: ipRulesKey })
  message.success($gettext('%{ address } blocked successfully', { address: ip }))
}

/** 扫描来源的公共列，点击 IP 按它筛选 */
export function useSourceColumns(onFilter: OnFilter) {
  const { isMobile } = useResponsive()
  const blocked = useBlockedIPs()

  const sourceColumns: DataTableColumn<any>[] = [
    {
      title: $gettext('Source IP'),
      key: 'source_ip',
      // 手机上“已阻止”换行显示，位置列才放得下
      width: isMobile ? 140 : 184,
      render: (_, { source_ip: ip }) => (
        <Flex wrap align="center" className="gap-x-1">
          <a className="break-all" onClick={() => onFilter({ ip })}>
            {ip}
          </a>
          {blocked.has(ip) && (
            <Tooltip
              title={$gettext(
                'Scan awareness runs before the system firewall, so it is normal for blocked IPs to continue generating scan records.',
              )}
            >
              <Tag>{$pgettext('firewall', 'Blocked')}</Tag>
            </Tooltip>
          )}
        </Flex>
      ),
    },
    {
      title: $gettext('Location'),
      key: 'country',
      minWidth: 112,
      ellipsis: true,
      // 直辖市等地区与城市同名
      render: (_, row) =>
        [...new Set([countryName(row.country), row.region, row.city])].filter(Boolean).join(' ') ||
        '-',
    },
  ]

  const blockColumn: DataTableColumn<any> = {
    title: $gettext('Actions'),
    key: 'actions',
    width: 70,
    render: (_, { source_ip: ip }) => (
      <RowActions
        actions={[
          !blocked.has(ip) && {
            key: 'block',
            label: $pgettext('firewall', 'Block'),
            danger: true,
            confirm: {
              type: 'danger',
              title: $pgettext('firewall', 'Block IP'),
              content: $pgettext('firewall', 'Block %{ ip }?', { ip }),
              okText: $pgettext('firewall', 'Block'),
            },
            onClick: () => handleBlock(ip),
          },
        ]}
      />
    ),
  }

  return { sourceColumns, blockColumn }
}

export const portColumn = (onFilter: OnFilter): DataTableColumn<any> => ({
  title: $gettext('Port'),
  key: 'port',
  width: 72,
  render: (_, { port }) => <a onClick={() => onFilter({ port })}>{port}</a>,
})
