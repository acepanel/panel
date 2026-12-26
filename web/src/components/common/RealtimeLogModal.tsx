import { Segmented } from 'antd'
import { useState } from 'react'

import AppModal from '@/components/system/AppModal'
import { $gettext } from '@/utils/gettext'

import ClearableLog from './ClearableLog'
import RealtimeLog, { type LogSource } from './RealtimeLog'

interface RealtimeLogModalProps extends LogSource {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 日志所属对象的名称，显示在标题里 */
  name?: string
  /** 有多份日志时传入，可切换，代替 path、service、container */
  sources?: { label: string; source: LogSource }[]
  /** 可清空，仅用于 path、service */
  clearable?: boolean
}

export default function RealtimeLogModal({
  open,
  onOpenChange,
  name,
  path,
  service,
  container,
  sources = [],
  clearable,
}: RealtimeLogModalProps) {
  const [selected, setSelected] = useState(0)
  const source = (sources[selected] ?? sources[0])?.source ?? { path, service, container }

  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="full"
      fill
      mask={{ closable: true }}
      title={[$gettext('Logs'), name].filter(Boolean).join(' - ')}
      afterClose={() => setSelected(0)}
    >
      {sources.length > 1 && (
        <Segmented
          className="mb-4 self-start"
          options={sources.map(({ label }, value) => ({ label, value }))}
          value={selected}
          onChange={setSelected}
        />
      )}
      {clearable ? (
        <ClearableLog {...source} fill />
      ) : (
        <RealtimeLog {...source} className="min-h-0 flex-1" />
      )}
    </AppModal>
  )
}
