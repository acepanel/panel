import { useQuery } from '@tanstack/react-query'
import { Form, Tabs } from 'antd'
import { useState } from 'react'

import project from '@/api/panel/project'
import systemctl from '@/api/panel/systemctl'
import type { Pair } from '@/components/common/PairInput'
import AppModal from '@/components/system/AppModal'
import LoadState from '@/components/system/LoadState'
import ModalFooter from '@/components/system/ModalFooter'
import SubmitButton from '@/components/system/SubmitButton'
import { confirmDiscard } from '@/utils/confirm'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

import { BasicFields, LimitFields, LogFields, RuntimeFields } from './EditFields'
import { isRunning, refreshAfterStart, refreshList } from './shared'

interface EditModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  project: { id: number; name: string }
}

export default function EditModal({ open, onOpenChange, project }: EditModalProps) {
  const [dirty, setDirty] = useState(false)

  const close = () => {
    setDirty(false)
    onOpenChange(false)
  }

  const handleClose = async () => {
    if (!dirty || (await confirmDiscard()) === 'discard') close()
  }

  return (
    <AppModal
      open={open}
      onOpenChange={() => void handleClose()}
      size="lg"
      fill
      title={$gettext('Edit Project - %{ name }', { name: project.name })}
    >
      <Content
        editId={project.id}
        dirty={dirty}
        onDirtyChange={setDirty}
        onCancel={() => void handleClose()}
        onClose={close}
      />
    </AppModal>
  )
}

interface ContentProps {
  editId: number
  dirty: boolean
  onDirtyChange: (dirty: boolean) => void
  /** 有修改时先询问 */
  onCancel: () => void
  onClose: () => void
}

function Content({ editId, ...props }: ContentProps) {
  const { data, error, refetch } = useQuery({
    queryKey: ['project', 'get', editId],
    queryFn: () => muteAlert(() => project.get(editId)),
  })
  if (!data) return <LoadState error={error} onRetry={refetch} />
  return <EditForm initial={data} {...props} />
}

// 接口按字节收发内存限制，表单按 MB 填写
const MB = 1024 * 1024

/** 服务文件里没写的项留空，不填入缺省值 */
const fromProject = (data: any) => ({
  id: data.id as number,
  name: data.name || '',
  description: data.description || '',
  root_dir: data.root_dir || '',
  working_dir: data.working_dir || '',
  exec_start_pre: data.exec_start_pre || '',
  exec_start_post: data.exec_start_post || '',
  exec_start: data.exec_start || '',
  exec_stop: data.exec_stop || '',
  exec_reload: data.exec_reload || '',
  user: data.user || '',
  restart: data.restart || 'no',
  restart_sec: data.restart_sec || '',
  restart_max: (data.restart_max || null) as number | null,
  timeout_start_sec: (data.timeout_start_sec || null) as number | null,
  timeout_stop_sec: (data.timeout_stop_sec || null) as number | null,
  environments: (data.environments || []) as Pair[],
  standard_output: data.standard_output || '',
  standard_error: data.standard_error || '',
  requires: data.requires || [],
  wants: data.wants || [],
  after: data.after || [],
  before: data.before || [],
  memory_limit: Math.round((data.memory_limit || 0) / MB),
  cpu_quota: data.cpu_quota ? `${data.cpu_quota}%` : '',
  no_new_privileges: data.no_new_privileges || false,
  protect_tmp: data.protect_tmp || false,
  protect_home: data.protect_home || false,
  protect_system: data.protect_system || '',
  read_write_paths: data.read_write_paths || [],
  read_only_paths: data.read_only_paths || [],
})

type Model = ReturnType<typeof fromProject>

// 0 表示不写入服务文件
const toPayload = (values: Model) => ({
  ...values,
  environments: values.environments.filter(({ key }) => key.trim()),
  restart_max: values.restart_max ?? 0,
  timeout_start_sec: values.timeout_start_sec ?? 0,
  timeout_stop_sec: values.timeout_stop_sec ?? 0,
  memory_limit: values.memory_limit * MB,
})

interface EditFormProps extends Omit<ContentProps, 'editId'> {
  initial: any
}

function EditForm({ initial, dirty, onDirtyChange, onCancel, onClose }: EditFormProps) {
  const [form] = Form.useForm<Model>()
  const [model] = useState(() => fromProject(initial))
  const [tab, setTab] = useState('basic')

  const handleSave = async (restart: boolean) => {
    const values: Model = form.getFieldsValue(true)
    await project.update(values.id, toPayload(values))
    try {
      if (restart) await systemctl.restart(values.name)
    } finally {
      void (restart ? refreshAfterStart() : refreshList())
      message.success($gettext('Saved successfully'))
      onClose()
    }
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={model}
      onValuesChange={() =>
        onDirtyChange(JSON.stringify(form.getFieldsValue(true)) !== JSON.stringify(model))
      }
      // 必填项都在第一个标签里，校验不通过时切过去
      onFieldsChange={(changed) => {
        if (changed.some(({ errors }) => errors?.length)) setTab('basic')
      }}
    >
      <Tabs
        activeKey={tab}
        onChange={setTab}
        more={{ trigger: ['click'] }}
        items={[
          {
            key: 'basic',
            label: $gettext('Basic Settings'),
            children: <BasicFields type={initial.type} />,
          },
          { key: 'runtime', label: $gettext('Runtime Settings'), children: <RuntimeFields /> },
          {
            key: 'limits',
            label: `${$gettext('Resource Limits')} / ${$gettext('Security')}`,
            children: <LimitFields />,
          },
          {
            key: 'logs',
            label: `${$gettext('Logs')} / ${$gettext('Other')}`,
            children: <LogFields />,
          },
        ]}
      />
      <ModalFooter
        onOk={() => handleSave(false)}
        onCancel={onCancel}
        secondary={
          dirty &&
          isRunning(initial.status) && (
            <SubmitButton type="default" htmlType="button" onSubmit={() => handleSave(true)}>
              {$gettext('Save and Restart')}
            </SubmitButton>
          )
        }
      />
    </Form>
  )
}
