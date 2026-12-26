import { DownOutlined } from '@ant-design/icons'

import SuggestInput from '@/components/common/SuggestInput'
import SaveField from '@/components/system/SaveField'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'

interface MirrorFieldProps {
  /** 已保存的地址 */
  value: string
  save: (mirror: string) => Promise<unknown>
  tip: string
  placeholder?: string
  options: { label: string; value: string }[]
  required?: boolean
}

/** 依赖下载源，可选预设也可手填，放在 FormSection 里 */
export default function MirrorField({
  value,
  save,
  tip,
  placeholder = $gettext('Select or enter mirror address'),
  options,
  required,
}: MirrorFieldProps) {
  const handleSave = async (mirror: string) => {
    await save(mirror)
    message.success($gettext('Saved successfully'))
  }

  return (
    <SaveField
      label={$gettext('Mirror Address')}
      extra={tip}
      rules={[{ required }]}
      saved={value}
      onSave={handleSave}
    >
      <SuggestInput suffix={<DownOutlined />} placeholder={placeholder} options={options} />
    </SaveField>
  )
}
