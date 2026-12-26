import { Alert, Form, Select } from 'antd'

import backup from '@/api/panel/backup'
import AppModal from '@/components/system/AppModal'
import ModalFooter from '@/components/system/ModalFooter'
import { formatDateTime } from '@/utils/common'
import { $gettext } from '@/utils/gettext'
import { notifyTaskSubmitted } from '@/utils/task'

import { namedDatabaseTypes } from './hooks/useBackupSources'
import TargetField, { type TargetFieldProps } from './TargetField'

interface RestoreModalProps extends TargetFieldProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 同一网站或数据库的全部备份 */
  group: any
  /** 默认选中的备份 */
  file: any
}

export default function RestoreModal({
  open,
  onOpenChange,
  group,
  file,
  type,
  targets,
}: RestoreModalProps) {
  const target = matchTarget(group?.name, { type, targets })

  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={[$gettext('Restore Backup'), group?.name].join(' - ')}
    >
      <RestoreForm
        // 选项到达后重建表单以取得默认值
        key={target}
        type={type}
        targets={targets}
        files={group?.items}
        initial={{ file: file?.path, target }}
        onClose={() => onOpenChange(false)}
      />
    </AppModal>
  )
}

/** 备份名称与现有的网站或数据库同名时才预选，否则由用户选择 */
const matchTarget = (name: string, { type, targets }: TargetFieldProps) => {
  if (type !== 'website' && !namedDatabaseTypes.includes(type)) return type
  const options = type === 'website' ? targets.websites : targets.databases
  return options.find(({ value }) => value === name)?.value
}

interface RestoreValues {
  file: string
  target?: string
}

interface RestoreFormProps extends TargetFieldProps {
  files: any[]
  initial: RestoreValues
  onClose: () => void
}

function RestoreForm({ type, targets, files, initial, onClose }: RestoreFormProps) {
  const [form] = Form.useForm<RestoreValues>()
  const path = Form.useWatch('file', form)

  const handleRestore = async () => {
    const { file, target } = form.getFieldsValue(true)
    await backup.restore(type, file, target)
    notifyTaskSubmitted()
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={initial}>
      <Alert
        showIcon
        className="mb-4"
        type="warning"
        title={$gettext('Restoring will overwrite the existing data and cannot be undone.')}
      />
      <Form.Item
        name="file"
        label={$gettext('Backup')}
        extra={files.find((item) => item.path === path)?.name}
      >
        <Select
          options={files.map((item) => ({
            label: `${formatDateTime(item.time)} · ${item.size}`,
            value: item.path,
          }))}
        />
      </Form.Item>
      <TargetField type={type} targets={targets} />
      <ModalFooter
        okText={$gettext('Restore')}
        okButtonProps={{ danger: true }}
        onOk={handleRestore}
        onCancel={onClose}
      />
    </Form>
  )
}
