import { Form, Input, InputNumber, Select, Switch } from 'antd'

import database from '@/api/panel/database'
import PasswordInput from '@/components/common/PasswordInput'
import PathPicker from '@/components/common/PathPicker'
import AppModal from '@/components/system/AppModal'
import FormGrid from '@/components/system/FormGrid'
import ModalFooter from '@/components/system/ModalFooter'
import { DATABASE_TYPES, databaseFeatures } from '@/utils/database'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import ServerLabel from './ServerLabel'

interface ServerModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 编辑时传入的列表行 */
  server?: any
}

export default function ServerModal({ open, onOpenChange, server }: ServerModalProps) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      title={server ? `${$gettext('Edit Server')} - ${server.name}` : $gettext('Add Server')}
    >
      <ServerForm server={server} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

const defaultType = DATABASE_TYPES[0]!

const defaultModel = () => ({
  type: defaultType,
  name: '',
  host: '127.0.0.1',
  port: databaseFeatures(defaultType).port,
  tls: false,
  tls_skip_verify: false,
  username: '',
  password: '',
  remark: '',
})

function ServerForm({ server, onClose }: { server?: any; onClose: () => void }) {
  const [form] = Form.useForm<ReturnType<typeof defaultModel>>()

  const handleTypeChange = (type: string) => {
    const { port, file } = databaseFeatures(type)
    form.setFieldsValue({ port, host: file ? '' : '127.0.0.1', ...(file && { tls: false }) })
  }

  const handleSubmit = async () => {
    const { type, name, host, port, tls, tls_skip_verify, username, password, remark } =
      form.getFieldsValue(true)
    const values = {
      host,
      port,
      tls: !databaseFeatures(type).file && tls,
      tls_skip_verify,
      username,
      password,
      remark,
    }
    if (server) {
      // 更新接口不接收名字和类型
      await database.serverUpdate(server.id, values)
    } else {
      await database.serverCreate({ ...values, type, name })
    }
    void queryClient.invalidateQueries({ queryKey: ['database', 'serverList'] })
    void queryClient.invalidateQueries({ queryKey: ['database', 'serverStatus'] })
    message.success(server ? $gettext('Saved successfully') : $gettext('Added successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={{ ...defaultModel(), ...server }}>
      <FormGrid columns={2}>
        <Form.Item name="type" label={$gettext('Type')} rules={[{ required: true }]}>
          <Select
            disabled={!!server}
            placeholder={$gettext('Select type')}
            options={DATABASE_TYPES.map((type) => ({
              label: <ServerLabel type={type} name={databaseFeatures(type).label} />,
              value: type,
            }))}
            onChange={handleTypeChange}
          />
        </Form.Item>
        <Form.Item name="name" label={$gettext('Name')} rules={[{ required: true }]}>
          <Input disabled={!!server} placeholder={$gettext('Enter database server name')} />
        </Form.Item>
      </FormGrid>
      <ConnectionFields />
      <Form.Item name="remark" label={$gettext('Remark')}>
        <Input.TextArea rows={2} />
      </Form.Item>
      <ModalFooter
        okText={server ? undefined : $gettext('Add')}
        onOk={handleSubmit}
        onCancel={onClose}
      />
    </Form>
  )
}

function ConnectionFields() {
  const type = Form.useWatch('type')
  const tls = Form.useWatch('tls')

  if (databaseFeatures(type).file) {
    return (
      <Form.Item name="host" label={$gettext('File Path')} rules={[{ required: true }]}>
        <PathPicker
          dir={false}
          placeholder={$gettext('Enter SQLite database file path, e.g. /data/app.db')}
        />
      </Form.Item>
    )
  }
  return (
    <FormGrid columns={2}>
      <Form.Item name="host" label={$gettext('Host')} rules={[{ required: true }]}>
        <Input placeholder={$gettext('Enter database server host')} />
      </Form.Item>
      <Form.Item name="port" label={$gettext('Port')} rules={[{ required: true }]}>
        <InputNumber
          className="w-full"
          min={1}
          max={65535}
          placeholder={$gettext('Enter database server port')}
        />
      </Form.Item>
      <Form.Item name="username" label={$gettext('Username')}>
        <Input placeholder={$gettext('Enter database server username')} />
      </Form.Item>
      <Form.Item name="password" label={$gettext('Password')}>
        <PasswordInput generate={false} placeholder={$gettext('Enter database server password')} />
      </Form.Item>
      <Form.Item
        name="tls"
        label={$gettext('TLS')}
        valuePropName="checked"
        extra={$gettext("Encrypt the connection using the server's TLS port.")}
      >
        <Switch />
      </Form.Item>
      {tls && (
        <Form.Item
          name="tls_skip_verify"
          label={$gettext('Ignore Certificate')}
          valuePropName="checked"
          extra={$gettext(
            'Turn on for self-signed certificates. The server identity is no longer verified.',
          )}
        >
          <Switch />
        </Form.Item>
      )}
    </FormGrid>
  )
}
