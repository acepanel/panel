import { useQuery } from '@tanstack/react-query'
import { Form, Input } from 'antd'
import { useState } from 'react'

import container from '@/api/panel/container'
import CommonEditor from '@/components/common/CommonEditor'
import PairInput, { type Pair } from '@/components/common/PairInput'
import AppModal from '@/components/system/AppModal'
import LoadState from '@/components/system/LoadState'
import ModalFooter from '@/components/system/ModalFooter'
import { confirmDiscard } from '@/utils/confirm'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

interface ComposeFormModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 为空时新建 */
  name: string
}

/** 有修改时关闭前先询问 */
export default function ComposeFormModal({ open, onOpenChange, name }: ComposeFormModalProps) {
  const [dirty, setDirty] = useState(false)

  const handleClose = () => {
    setDirty(false)
    onOpenChange(false)
  }
  const handleCancel = async () => {
    if (!dirty || (await confirmDiscard()) === 'discard') handleClose()
  }

  const formProps = { onDirtyChange: setDirty, onCancel: handleCancel, onClose: handleClose }
  return (
    <AppModal
      open={open}
      onOpenChange={() => void handleCancel()}
      size="lg"
      title={name ? `${$gettext('Edit Compose')} - ${name}` : $gettext('Create Compose')}
    >
      {name ? <EditContent name={name} {...formProps} /> : <ComposeForm {...formProps} />}
    </AppModal>
  )
}

interface ComposeModel {
  name: string
  compose: string
  envs: Pair[]
}

const defaultModel: ComposeModel = { name: '', compose: '', envs: [] }

interface ComposeFormProps {
  /** 编辑时传入 */
  initial?: ComposeModel
  onDirtyChange: (dirty: boolean) => void
  onCancel: () => void
  onClose: () => void
}

function EditContent({ name, ...props }: ComposeFormProps & { name: string }) {
  const { data, error, refetch } = useQuery<ComposeModel>({
    queryKey: ['container', 'composeGet', name],
    queryFn: () => muteAlert(() => container.composeGet(name)),
  })
  if (!data) return <LoadState error={error} onRetry={refetch} />
  const { compose, envs } = data
  return <ComposeForm initial={{ name, compose, envs }} {...props} />
}

function ComposeForm({ initial, onDirtyChange, onCancel, onClose }: ComposeFormProps) {
  const [form] = Form.useForm<ComposeModel>()
  // 编辑期间重新读取也不改变比较的基准
  const [model] = useState(initial ?? defaultModel)

  const handleSubmit = async () => {
    const { name, compose, envs }: ComposeModel = form.getFieldsValue(true)
    const values = { name, compose, envs: envs.filter(({ key }) => key) }
    if (initial) await container.composeUpdate(initial.name, values)
    else await container.composeCreate(values)
    void queryClient.invalidateQueries({ queryKey: ['container', 'composeList'] })
    message.success(initial ? $gettext('Saved successfully') : $gettext('Created successfully'))
    onClose()
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={model}
      onValuesChange={() =>
        onDirtyChange(JSON.stringify(form.getFieldsValue(true)) !== JSON.stringify(model))
      }
    >
      {!initial && (
        <Form.Item name="name" label={$gettext('Compose Name')} rules={[{ required: true }]}>
          <Input />
        </Form.Item>
      )}
      <Form.Item name="compose" label={$gettext('Compose')} rules={[{ required: true }]}>
        <CommonEditor lang="yaml" height="50vh" />
      </Form.Item>
      <Form.Item name="envs" label={$gettext('Environment Variables')}>
        <PairInput
          keyPlaceholder={$gettext('Variable name')}
          valuePlaceholder={$gettext('Variable value')}
        />
      </Form.Item>
      <ModalFooter
        okText={initial ? $gettext('Save') : $gettext('Create')}
        onOk={handleSubmit}
        onCancel={onCancel}
      />
    </Form>
  )
}
