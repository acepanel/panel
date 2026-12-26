import { Form, Select } from 'antd'

import backup from '@/api/panel/backup'
import AppModal from '@/components/system/AppModal'
import ModalFooter from '@/components/system/ModalFooter'
import { $gettext } from '@/utils/gettext'
import { notifyTaskSubmitted } from '@/utils/task'

import { localOnlyTip } from './backups'
import { namedDatabaseTypes } from './hooks/useBackupSources'
import TargetField, { type TargetFieldProps } from './TargetField'

interface CreateModalProps extends TargetFieldProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export default function CreateModal({ open, onOpenChange, type, targets }: CreateModalProps) {
  const target = defaultTarget({ type, targets })

  return (
    <AppModal open={open} onOpenChange={onOpenChange} size="sm" title={$gettext('Create Backup')}>
      <CreateForm
        // 网站列表到达后重建表单以取得默认值
        key={target}
        type={type}
        targets={targets}
        target={target}
        onClose={() => onOpenChange(false)}
      />
    </AppModal>
  )
}

const defaultTarget = ({ type, targets }: TargetFieldProps): string | null => {
  if (type === 'website') return targets.websites[0]?.value ?? null
  // 整实例备份以类型名为目标
  return namedDatabaseTypes.includes(type) ? null : type
}

interface CreateFormProps extends TargetFieldProps {
  target: string | null
  onClose: () => void
}

function CreateForm({ type, targets, target, onClose }: CreateFormProps) {
  const [form] = Form.useForm<{ target: string | null; storage: number }>()
  const remote = !!Form.useWatch('storage', form)

  const handleCreate = async () => {
    const { target, storage } = form.getFieldsValue(true)
    await backup.create(type, target, storage)
    notifyTaskSubmitted()
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={{ target, storage: 0 }}>
      <TargetField type={type} targets={targets} />
      <Form.Item name="storage" label={$gettext('Backup Storage')} extra={remote && localOnlyTip()}>
        <Select
          // 选项加载前不显示原始编号
          options={targets.storages.length > 0 ? targets.storages : [{ label: '', value: 0 }]}
        />
      </Form.Item>
      <ModalFooter okText={$gettext('Create')} onOk={handleCreate} onCancel={onClose} />
    </Form>
  )
}
