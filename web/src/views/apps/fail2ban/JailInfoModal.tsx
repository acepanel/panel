import { useQuery } from '@tanstack/react-query'
import { Descriptions, Flex, Typography } from 'antd'

import fail2ban from '@/api/apps/fail2ban'
import AppModal from '@/components/system/AppModal'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import LoadState from '@/components/system/LoadState'
import RowActions from '@/components/system/RowActions'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

interface JailInfoModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  name: string
  onUnbanned: () => void
}

export default function JailInfoModal({
  open,
  onOpenChange,
  name,
  onUnbanned,
}: JailInfoModalProps) {
  return (
    <AppModal
      size="sm"
      open={open}
      onOpenChange={onOpenChange}
      mask={{ closable: true }}
      title={`${$gettext('Ban List')} - ${name}`}
    >
      <Content name={name} onUnbanned={onUnbanned} />
    </AppModal>
  )
}

function Content({ name, onUnbanned }: Pick<JailInfoModalProps, 'name' | 'onUnbanned'>) {
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['fail2ban', 'jail', name],
    queryFn: () => muteAlert(() => fail2ban.jail(name)),
  })
  if (error || !data) return <LoadState error={error} onRetry={refetch} />

  const handleUnban = async (ip: string) => {
    await fail2ban.unban(name, ip)
    void refetch()
    onUnbanned()
    message.success($gettext('Unbanned successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: 'IP',
      key: 'ip',
      dataIndex: 'ip',
      minWidth: 200,
      render: (ip) => <Typography.Text copyable>{ip}</Typography.Text>,
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 100,
      render: (_, { ip }) => (
        <RowActions
          actions={[
            {
              key: 'unban',
              label: $gettext('Unban'),
              confirm: {
                content: $gettext('Are you sure you want to unban %{ ip }?', { ip }),
                okText: $gettext('Unban'),
              },
              onClick: () => handleUnban(ip),
            },
          ]}
        />
      ),
    },
  ]

  return (
    <Flex vertical gap="medium">
      <Descriptions
        size="small"
        column={2}
        items={[
          {
            key: 'current',
            label: $gettext('Currently Banned'),
            children: data.currently_ban,
          },
          { key: 'total', label: $gettext('Total Bans'), children: data.total_ban },
        ]}
      />
      <DataTable
        rowKey="ip"
        size="small"
        striped
        loading={isFetching}
        columns={columns}
        dataSource={data.banned_list}
      />
    </Flex>
  )
}
