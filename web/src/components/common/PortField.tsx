import { InputNumber } from 'antd'

import SaveField from '@/components/system/SaveField'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'

interface PortFieldProps {
  saved: number
  tip: string
  save: (port: number) => Promise<unknown>
  onSaved: () => unknown
  /** 保存后会重启服务 */
  restart?: boolean
}

/** 应用的访问端口，放在 FormSection 里 */
export default function PortField({ saved, tip, save, onSaved, restart }: PortFieldProps) {
  const handleSave = async (port: number) => {
    await save(port)
    message.success($gettext('Saved successfully'))
    await onSaved()
  }

  return (
    <SaveField
      label={$gettext('Port')}
      extra={tip}
      rules={[{ required: true }]}
      saved={saved}
      restart={restart}
      onSave={handleSave}
    >
      <InputNumber className="w-full" min={1} max={65535} />
    </SaveField>
  )
}
