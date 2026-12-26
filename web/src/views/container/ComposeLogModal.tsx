import { useQuery } from '@tanstack/react-query'
import { Empty, Select } from 'antd'
import { useState } from 'react'

import container from '@/api/panel/container'
import RealtimeLog from '@/components/common/RealtimeLog'
import AppModal from '@/components/system/AppModal'
import LoadState from '@/components/system/LoadState'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

import { containerStatus } from './containerStatus'

interface ComposeLogModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 编排名称 */
  name: string
}

export default function ComposeLogModal({ open, onOpenChange, name }: ComposeLogModalProps) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="full"
      fill
      mask={{ closable: true }}
      title={`${$gettext('Logs')} - ${name}`}
    >
      <Content name={name} />
    </AppModal>
  )
}

function Content({ name }: { name: string }) {
  const [selected, setSelected] = useState<string>()
  const {
    data: containers,
    error,
    refetch,
  } = useQuery<{ name: string; state: string }[]>({
    queryKey: ['container', 'composeContainers', name],
    queryFn: () => muteAlert(() => container.composeContainers(name)),
  })
  if (!containers) return <LoadState error={error} onRetry={refetch} />

  const current = selected ?? containers[0]?.name
  if (!current) {
    return <Empty description={$gettext('No containers, please start the compose first')} />
  }
  return (
    <>
      <Select
        className="mb-4 self-start max-md:w-full md:min-w-80"
        showSearch={{ optionFilterProp: 'label' }}
        value={current}
        options={containers.map((item) => ({
          label: `${item.name} (${containerStatus(item.state).text})`,
          value: item.name,
        }))}
        onChange={setSelected}
      />
      <RealtimeLog container={current} className="min-h-0 flex-1" />
    </>
  )
}
