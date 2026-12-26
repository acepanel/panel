import { useQuery } from '@tanstack/react-query'
import { Checkbox, Form, Input } from 'antd'
import { Fragment } from 'react'

import file from '@/api/panel/file'
import SuggestInput from '@/components/common/SuggestInput'
import AppModal from '@/components/system/AppModal'
import LoadState from '@/components/system/LoadState'
import ModalFooter from '@/components/system/ModalFooter'
import { selectActiveSelected, useFileStore } from '@/stores'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

import { refreshFiles } from './fileOps'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export default function PermissionModal({ open, onOpenChange }: Props) {
  const selected = useFileStore(selectActiveSelected)

  const target =
    selected.length > 1 ? $gettext('%{count} item(s)', { count: selected.length }) : selected[0]

  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={`${$gettext('Permission')} - ${target}`}
    >
      <Content paths={selected} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

interface ContentProps {
  paths: string[]
  onClose: () => void
}

function Content({ paths, onClose }: ContentProps) {
  // 批量修改时以第一项的权限为初值
  const path = paths[0]!
  const { data, error, refetch } = useQuery({
    queryKey: ['file', 'info', path],
    queryFn: () => muteAlert(() => file.info(path)),
  })
  if (!data) return <LoadState error={error} onRetry={refetch} />
  return <PermissionForm paths={paths} initial={data} onClose={onClose} />
}

/** 八进制权限的后三位，依次为属主、属组、其他用户 */
const lastDigits = (mode: string) => mode.padStart(3, '0').slice(-3)

const accounts = [{ value: 'www' }, { value: 'root' }]

function PermissionForm({ paths, initial, onClose }: ContentProps & { initial: any }) {
  const [form] = Form.useForm()

  const handlePermission = async () => {
    const { mode, owner, group, recursive } = form.getFieldsValue(true)
    const results = await Promise.allSettled(
      paths.map((path) => file.permission(path, `0${mode}`, owner, group, recursive)),
    )
    void refreshFiles()
    if (results.some(({ status }) => status === 'rejected')) return

    const { activeTabId, setSelected } = useFileStore.getState()
    onClose()
    setSelected(activeTabId, [])
    message.success($gettext('Saved successfully'))
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={{
        // 没有特殊权限位时显示三位
        mode: initial.mode.replace(/^0/, ''),
        owner: initial.owner,
        group: initial.group,
        recursive: false,
      }}
    >
      <Form.Item name="mode" label={$gettext('Permission')} rules={[{ required: true }]}>
        <Input onFocus={({ target }) => target.select()} />
      </Form.Item>
      <Form.Item name="mode" noStyle>
        <ModeMatrix />
      </Form.Item>
      <div className="grid grid-cols-2 gap-x-6">
        <Form.Item name="owner" label={$gettext('Owner')} rules={[{ required: true }]}>
          <SuggestInput options={accounts} />
        </Form.Item>
        <Form.Item name="group" label={$gettext('Group')} rules={[{ required: true }]}>
          <SuggestInput options={accounts} />
        </Form.Item>
      </div>
      <Form.Item name="recursive" valuePropName="checked">
        <Checkbox>{$gettext('Apply to all files and subdirectories')}</Checkbox>
      </Form.Item>
      <ModalFooter onOk={handlePermission} onCancel={onClose} />
    </Form>
  )
}

interface ModeMatrixProps {
  value?: string
  onChange?: (value: string) => void
}

/** 与八进制输入框共用同一个字段 */
function ModeMatrix({ value = '', onChange }: ModeMatrixProps) {
  const digits = Array.from(lastDigits(value), (digit) => Number(digit) & 7)
  const bits = [
    { label: $gettext('Read'), value: 4 },
    { label: $gettext('Write'), value: 2 },
    { label: $gettext('Execute'), value: 1 },
  ]

  return (
    <div className="mb-6 grid grid-cols-[max-content_1fr] gap-x-6 gap-y-3">
      {[$gettext('Owner'), $gettext('Group'), $gettext('Others')].map((label, index) => (
        <Fragment key={index}>
          <span className="text-text-secondary">{label}</span>
          <Checkbox.Group
            options={bits}
            value={bits.map((bit) => bit.value).filter((bit) => digits[index]! & bit)}
            onChange={(checked) => {
              const digit = checked.reduce((sum, bit) => sum + bit, 0)
              // 保留特殊权限位
              onChange?.(value.slice(0, -3) + digits.with(index, digit).join(''))
            }}
          />
        </Fragment>
      ))}
    </div>
  )
}
