import { useQuery } from '@tanstack/react-query'
import { Button, Form, Input, Select, Switch, Typography } from 'antd'
import { useRef } from 'react'

import cron from '@/api/panel/cron'
import CronSelector from '@/components/common/CronSelector'
import AppModal from '@/components/system/AppModal'
import FormGrid from '@/components/system/FormGrid'
import LoadState from '@/components/system/LoadState'
import ModalFooter from '@/components/system/ModalFooter'
import { formatDateTime } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { openPage } from '@/utils/navigation'
import { queryClient } from '@/utils/query'

import {
  createModel,
  defaultTargets,
  fetchTask,
  generateName,
  scheduleOf,
  type Model,
  type TaskPreset,
} from './model'
import { TypeFields, UrlAdvanced } from './TypeFields'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 不传时为创建 */
  editItem?: { id: number; name: string }
  /** 从其它页面创建时传入，创建后提示去任务页查看 */
  preset?: TaskPreset
}

export default function CreateModal({ open, onOpenChange, editItem, preset }: Props) {
  const handleClose = () => onOpenChange(false)

  const handleCreated = () => {
    if (!preset) return message.success($gettext('Created successfully'))
    const key = 'cron-created'
    const handleView = () => {
      message.destroy(key)
      openPage('/task', 'cron')
    }
    message.success({
      key,
      duration: 5,
      content: (
        <>
          {$gettext('Created successfully')}
          <Button type="link" size="small" onClick={handleView}>
            {$gettext('View')}
          </Button>
        </>
      ),
    })
  }

  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      title={
        editItem
          ? [$gettext('Edit Scheduled Task'), editItem.name].join(' - ')
          : $gettext('Create Scheduled Task')
      }
    >
      {editItem ? (
        <EditContent editId={editItem.id} onClose={handleClose} />
      ) : (
        <TaskForm initial={createModel(preset)} onCreated={handleCreated} onClose={handleClose} />
      )}
    </AppModal>
  )
}

function EditContent({ editId, onClose }: { editId: number; onClose: () => void }) {
  const { data, error, refetch } = useQuery({
    queryKey: ['cron', 'get', editId],
    queryFn: () => fetchTask(editId),
  })
  if (!data) return <LoadState error={error} onRetry={refetch} />
  return <TaskForm initial={data.model} createdAt={data.createdAt} onClose={onClose} />
}

// 这些字段变化时重新生成任务名
const nameSources = ['type', 'sub_type', 'targets', 'url', 'method']

interface TaskFormProps {
  initial: Model
  /** 修改时传入 */
  createdAt?: string
  onCreated?: () => void
  onClose: () => void
}

function TaskForm({ initial, createdAt, onCreated, onClose }: TaskFormProps) {
  const [form] = Form.useForm<Model>()
  // 修改时不显示类型，须 preserve 才能取到
  const type = Form.useWatch('type', { form, preserve: true })
  // 手动改过的字段不再跟随类型和对象变化
  const edited = useRef(new Set<string>())
  const isEdit = initial.id > 0

  const follow = (values: Partial<Model>) => {
    for (const [field, value] of Object.entries(values)) {
      if (!edited.current.has(field)) form.setFieldValue(field as keyof Model, value)
    }
  }

  const handleValuesChange = (changed: Partial<Model>) => {
    Object.keys(changed).forEach((field) => edited.current.add(field))
    if (changed.type) {
      form.setFieldValue('sub_type', 'website')
      form.setFieldValue('targets', [])
      follow(scheduleOf(changed.type))
    } else if (changed.sub_type) {
      form.setFieldValue('targets', defaultTargets(changed.sub_type))
    }
    if (!isEdit && nameSources.some((field) => field in changed)) {
      follow({ name: generateName(form.getFieldsValue(true)) })
    }
  }

  const handleSubmit = async () => {
    const { headers, targets, ...values }: Model = form.getFieldsValue(true)
    const data = {
      ...values,
      targets: targets.filter(Boolean),
      headers: Object.fromEntries(
        headers.filter(({ key }) => key).map(({ key, value }) => [key, value]),
      ),
    }
    await (isEdit ? cron.update(data.id, data) : cron.create(data))
    void queryClient.invalidateQueries({ queryKey: ['cron', 'list'] })
    if (isEdit) message.success($gettext('Saved successfully'))
    onCreated?.()
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={initial} onValuesChange={handleValuesChange}>
      <FormGrid columns={isEdit ? 1 : 2}>
        {!isEdit && (
          <Form.Item name="type" label={$gettext('Task Type')}>
            <Select
              options={[
                { label: $gettext('Run Script'), value: 'shell' },
                { label: $gettext('Backup Data'), value: 'backup' },
                { label: $gettext('Log Rotation'), value: 'cutoff' },
                { label: $gettext('Access URL'), value: 'url' },
                { label: $gettext('Sync Time'), value: 'synctime' },
              ]}
            />
          </Form.Item>
        )}
        <Form.Item name="name" label={$gettext('Task Name')} rules={[{ required: true }]}>
          <Input />
        </Form.Item>
      </FormGrid>
      <TypeFields type={type} />
      <Form.Item name="time" label={$gettext('Task Schedule')} rules={[{ required: true }]}>
        {/* 只在挂载时解析，类型变化后重建以显示新的缺省值 */}
        <CronSelector key={type} />
      </Form.Item>
      <Form.Item
        name="flock"
        label={$gettext('Process Lock')}
        extra={$gettext(
          'Prevent duplicate execution: skip this run if the previous one is still running',
        )}
      >
        <Switch />
      </Form.Item>
      {type === 'url' && <UrlAdvanced initial={initial} />}
      <ModalFooter
        okText={isEdit ? $gettext('Save') : $gettext('Create')}
        onOk={handleSubmit}
        onCancel={onClose}
        extra={
          createdAt && (
            <Typography.Text type="secondary" className="self-center">
              {$gettext('Creation Time')} {formatDateTime(createdAt)}
            </Typography.Text>
          )
        }
      />
    </Form>
  )
}
