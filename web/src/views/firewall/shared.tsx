import { DownOutlined, LoadingOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { Alert, Tag } from 'antd'

import toolboxSSH from '@/api/panel/toolbox-ssh'
import Popselect from '@/components/common/Popselect'
import { useAsyncPending } from '@/hooks/useAsyncPending'
import { confirmAction } from '@/utils/confirm'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

export const statusKey = ['firewall', 'status']

export type PortRange = readonly [start: number, end: number]

export const protocolOptions = [
  { label: 'TCP', value: 'tcp' },
  { label: 'UDP', value: 'udp' },
  { label: 'TCP/UDP', value: 'tcp/udp' },
]

export const familyOptions = [
  { label: 'IPv4', value: 'ipv4' },
  { label: 'IPv6', value: 'ipv6' },
]

export const strategyOptions = () => [
  { label: $gettext('Accept'), value: 'accept' },
  { label: $gettext('Drop'), value: 'drop' },
  { label: $gettext('Reject'), value: 'reject' },
]

export const directionOptions = () => [
  { label: $gettext('Inbound'), value: 'in' },
  { label: $gettext('Outbound'), value: 'out' },
]

/** 规则没有编号，以全部内容标识 */
export const ruleKey = (rule: any) => JSON.stringify(rule)

export const strategyText = (strategy: string) => {
  if (strategy === 'mark') return $gettext('Mark')
  return strategyOptions().find(({ value }) => value === strategy)?.label ?? $gettext('Unknown')
}

export const directionText = (direction: string) =>
  directionOptions().find(({ value }) => value === direction)?.label ?? $gettext('Unknown')

// 反向代理访问时以浏览器连接的端口为准
const panelPort = Number(location.port || (location.protocol === 'https:' ? 443 : 80))

/** 读取失败时按默认端口 */
function useSshPort(enabled = true): number {
  const { data } = useQuery({
    queryKey: ['toolbox-ssh', 'info'],
    queryFn: () => muteAlert(() => toolboxSSH.info()),
    staleTime: 5 * 60_000,
    gcTime: 5 * 60_000,
    enabled,
  })
  return data?.port ?? 22
}

/** 启用防火墙前的提醒 */
export function useEnableWarning(): string {
  const sshPort = useSshPort()
  return $gettext(
    'Existing rules take effect immediately. If they do not allow the panel port %{ panel } and the SSH port %{ ssh }, you will be disconnected.',
    { panel: panelPort, ssh: sshPort },
  )
}

interface AccessScope {
  direction: string
  protocol: string
  range: PortRange
}

/** 规则涉及面板或 SSH 端口时的提醒 */
export function useAccessRisks(scopes: AccessScope[]): string[] {
  const inbound = scopes.filter(
    ({ direction, protocol }) => direction === 'in' && protocol !== 'udp',
  )
  const sshPort = useSshPort(inbound.length > 0)

  return [
    { name: $gettext('Panel'), port: panelPort },
    { name: 'SSH', port: sshPort },
  ]
    .filter(({ port }) => inbound.some(({ range: [start, end] }) => port >= start && port <= end))
    .map(({ name, port }) =>
      $gettext('Port %{ port } is used by %{ name }. You may be disconnected.', { port, name }),
    )
}

export function AccessRisk({ scopes }: { scopes: AccessScope[] }) {
  return useAccessRisks(scopes).map((risk) => (
    <div key={risk} className="text-warning">
      {risk}
    </div>
  ))
}

interface StrategyCellProps {
  /** 确认里显示的规则名 */
  name: string
  rule: any
  range: PortRange
  onChange: (strategy: string) => Promise<unknown>
}

/** 策略标签，点击可改，改成丢弃或拒绝时先确认 */
export function StrategyCell({ name, rule, range, onChange }: StrategyCellProps) {
  const [pending, run] = useAsyncPending()
  const { strategy } = rule
  const color = { accept: 'green', drop: 'red', reject: 'red' }[strategy as string]

  if (!color) return <Tag>{strategyText(strategy)}</Tag>
  if (pending) {
    return (
      <Tag color={color}>
        {strategyText(strategy)}
        <LoadingOutlined className="ms-1" />
      </Tag>
    )
  }

  const handleChange = (value: string) => {
    if (value === strategy) return
    if (value === 'accept') return void run(() => onChange(value))
    void confirmAction({
      title: `${name} ${strategyText(strategy)} → ${strategyText(value)}`,
      content: <AccessRisk scopes={[{ ...rule, range }]} />,
      okText: strategyText(value),
      onConfirm: () => onChange(value),
    })
  }

  return (
    <Popselect
      trigger={['click']}
      options={strategyOptions()}
      value={strategy}
      onChange={handleChange}
    >
      <Tag color={color} className="cursor-pointer hover:opacity-60">
        {strategyText(strategy)}
        <DownOutlined className="ms-1" />
      </Tag>
    </Popselect>
  )
}

/** IPv6 地址较长，放不下时换行 */
export function AddressText({ children }: { children: string }) {
  return <span className="break-all">{children}</span>
}

/** 去掉空行和重复的地址 */
export const filledAddresses = (address: string[] = []) => [
  ...new Set(address.map((item) => item.trim()).filter(Boolean)),
]

export interface CreateFailure {
  name: string
  reason: string
}

/** 逐条创建，得到失败的条目和原因 */
export async function createEach<T>(items: T[], create: (item: T) => Promise<unknown>) {
  const results = await Promise.allSettled(items.map((item) => muteAlert(() => create(item))))
  return results.flatMap((result, index) =>
    result.status === 'rejected'
      ? [{ item: items[index]!, reason: (result.reason as Error).message }]
      : [],
  )
}

/** 逐条写明未能创建的原因 */
export function FailureAlert({ failures }: { failures: CreateFailure[] }) {
  if (failures.length === 0) return null
  return (
    <Alert
      showIcon
      type="error"
      className="mb-6"
      title={$gettext('Failed: %{ count }', { count: failures.length })}
      description={
        <div className="cus-scroll-y max-h-40 break-all whitespace-pre-wrap">
          {failures.map(({ name, reason }) => (
            <div key={name}>{`${name}: ${reason}`}</div>
          ))}
        </div>
      }
    />
  )
}
