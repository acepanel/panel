import { useQuery } from '@tanstack/react-query'
import { Form, Input, InputNumber, Radio } from 'antd'

import ssh from '@/api/panel/ssh'
import PasswordInput from '@/components/common/PasswordInput'
import AppModal from '@/components/system/AppModal'
import FormGrid from '@/components/system/FormGrid'
import LoadState from '@/components/system/LoadState'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import type { Host } from './HostList'

interface HostModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 缺省时新建 */
  host?: Host
}

export default function HostModal({ open, onOpenChange, host }: HostModalProps) {
  const handleClose = () => onOpenChange(false)

  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      title={host ? `${$gettext('Edit Host')} - ${host.name}` : $gettext('Create Host')}
    >
      {host ? (
        <EditContent editId={host.id} onClose={handleClose} />
      ) : (
        <HostForm initial={defaultModel()} onClose={handleClose} />
      )}
    </AppModal>
  )
}

type Model = ReturnType<typeof defaultModel>

const defaultModel = () => ({
  name: '',
  host: '',
  port: 22 as number | null,
  auth_method: 'password',
  user: 'root',
  password: '',
  key: '',
  passphrase: '',
  remark: '',
})

const fromHost = ({ name, host, port, config, remark }: any): Model => ({
  name,
  host,
  port,
  auth_method: config.auth_method,
  user: config.user,
  password: config.password,
  key: config.key,
  passphrase: config.passphrase || '',
  remark,
})

function EditContent({ editId, onClose }: { editId: number; onClose: () => void }) {
  const { data, error, refetch } = useQuery({
    queryKey: ['ssh', 'get', editId],
    queryFn: () => muteAlert(() => ssh.get(editId)),
  })
  if (!data) return <LoadState error={error} onRetry={refetch} />
  return <HostForm editId={editId} initial={fromHost(data)} onClose={onClose} />
}

interface HostFormProps {
  editId?: number
  initial: Model
  onClose: () => void
}

function HostForm({ editId, initial, onClose }: HostFormProps) {
  const [form] = Form.useForm<Model>()

  const handleSubmit = async () => {
    const values: Model = form.getFieldsValue(true)
    if (editId) await ssh.update(editId, values)
    else await ssh.create(values)
    void queryClient.invalidateQueries({ queryKey: ['ssh', 'list'] })
    message.success(editId ? $gettext('Saved successfully') : $gettext('Created successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={initial}>
      <FormGrid columns={2}>
        <Form.Item name="host" label={$gettext('Address')} rules={[{ required: true }]}>
          <Input placeholder="192.168.1.10" />
        </Form.Item>
        <Form.Item name="port" label={$gettext('Port')} rules={[{ required: true }]}>
          <InputNumber className="w-full" min={1} max={65535} />
        </Form.Item>
        <Form.Item name="user" label={$gettext('Username')} rules={[{ required: true }]}>
          <Input placeholder="root" />
        </Form.Item>
        <Form.Item name="auth_method" label={$gettext('Authentication Method')}>
          <Radio.Group
            optionType="button"
            options={[
              { label: $gettext('Password'), value: 'password' },
              { label: $gettext('Private Key'), value: 'publickey' },
            ]}
          />
        </Form.Item>
      </FormGrid>
      <CredentialFields />
      <NameField />
      <Form.Item name="remark" label={$gettext('Remarks')}>
        <Input.TextArea autoSize={{ minRows: 2 }} />
      </Form.Item>
      <ModalFooter
        okText={editId ? $gettext('Save') : $gettext('Create')}
        onOk={handleSubmit}
        onCancel={onClose}
      />
    </Form>
  )
}

/** 留空时以地址为名 */
function NameField() {
  const host = Form.useWatch('host')

  return (
    <Form.Item name="name" label={$gettext('Name')}>
      <Input placeholder={host} />
    </Form.Item>
  )
}

function CredentialFields() {
  const authMethod = Form.useWatch('auth_method')

  if (authMethod === 'publickey') {
    return (
      <>
        <Form.Item name="key" label={$gettext('Private Key')} rules={[{ required: true }]}>
          <Input.TextArea rows={5} />
        </Form.Item>
        <Form.Item
          name="passphrase"
          label={$gettext('Passphrase')}
          extra={$gettext('Leave empty if key has no passphrase')}
        >
          <PasswordInput generate={false} />
        </Form.Item>
      </>
    )
  }
  return (
    <Form.Item name="password" label={$gettext('Password')} rules={[{ required: true }]}>
      <PasswordInput generate={false} />
    </Form.Item>
  )
}
