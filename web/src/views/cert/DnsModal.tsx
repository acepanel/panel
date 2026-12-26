import { Form, Input, Select, Switch } from 'antd'
import { use } from 'react'

import cert from '@/api/panel/cert'
import PasswordInput from '@/components/common/PasswordInput'
import AppModal from '@/components/system/AppModal'
import FormGrid from '@/components/system/FormGrid'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import { CertContext } from './certContext'
import { dnsListKey, type CredentialModalProps } from './certs'
import OptionsGate from './OptionsGate'

export default function DnsModal({ open, onOpenChange, ...props }: CredentialModalProps) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={
        props.editItem ? `${$gettext('Edit DNS')} - ${props.editItem.name}` : $gettext('Create DNS')
      }
    >
      <OptionsGate>
        <DnsForm {...props} onClose={() => onOpenChange(false)} />
      </OptionsGate>
    </AppModal>
  )
}

const defaultModel = {
  data: { ak: '', sk: '', dns_server: '8.8.8.8', skip_verify: false },
  type: 'aliyun',
  name: '',
}

type Model = typeof defaultModel

const fromItem = ({ name, type, dns_param }: any): Model => ({
  data: {
    ak: dns_param.ak,
    sk: dns_param.sk,
    dns_server: dns_param.dns_server || '8.8.8.8',
    skip_verify: dns_param.skip_verify,
  },
  type,
  name,
})

interface DnsFormProps extends Pick<CredentialModalProps, 'editItem' | 'onCreated'> {
  onClose: () => void
}

function DnsForm({ editItem, onCreated, onClose }: DnsFormProps) {
  const { dnsProviders } = use(CertContext)
  const [form] = Form.useForm<Model>()

  const handleSubmit = async () => {
    const values: Model = form.getFieldsValue(true)
    const created = editItem
      ? await cert.dnsUpdate(editItem.id, values)
      : await cert.dnsCreate(values)
    // 选项更新后再选中，避免下拉框先显示编号
    await queryClient.invalidateQueries({ queryKey: dnsListKey })
    message.success(editItem ? $gettext('Saved successfully') : $gettext('Created successfully'))
    onClose()
    if (created) onCreated?.(created.id)
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={editItem ? fromItem(editItem) : defaultModel}
    >
      <FormGrid columns={2}>
        <Form.Item name="name" label={$gettext('Note Name')} rules={[{ required: true }]}>
          <Input placeholder={$gettext('Enter note name')} />
        </Form.Item>
        <Form.Item name="type" label={$gettext('Type')} rules={[{ required: true }]}>
          <Select options={dnsProviders} />
        </Form.Item>
        <CredentialFields />
        <Form.Item
          name={['data', 'dns_server']}
          label={$gettext('DNS Server')}
          extra={$gettext('DNS server for propagation check, e.g. 8.8.8.8')}
        >
          <Input placeholder="8.8.8.8" />
        </Form.Item>
        <Form.Item
          name={['data', 'skip_verify']}
          label={$gettext('Skip DNS Verification')}
          extra={$gettext('For intranet environments, will wait 60s instead of polling DNS')}
        >
          <Switch />
        </Form.Item>
      </FormGrid>
      <ModalFooter
        okText={editItem ? undefined : $gettext('Create')}
        onOk={handleSubmit}
        onCancel={onClose}
      />
    </Form>
  )
}

interface CredentialField {
  key: 'ak' | 'sk'
  label: string
  placeholder?: string
  extra?: string
  /** 密钥或密码，不直接显示 */
  secret?: boolean
}

/** 各服务商的凭据字段，数组顺序即表单展示顺序 */
const credentialFields = (): Record<string, CredentialField[]> => ({
  aliyun: [
    { key: 'ak', label: 'AccessKey ID', placeholder: $gettext('Enter Aliyun AccessKey ID') },
    {
      key: 'sk',
      label: 'AccessKey Secret',
      placeholder: $gettext('Enter Aliyun AccessKey Secret'),
      secret: true,
    },
  ],
  tencent: [
    { key: 'ak', label: 'SecretId', placeholder: $gettext('Enter Tencent Cloud SecretId') },
    {
      key: 'sk',
      label: 'SecretKey',
      placeholder: $gettext('Enter Tencent Cloud SecretKey'),
      secret: true,
    },
  ],
  huawei: [
    { key: 'ak', label: 'AccessKeyId', placeholder: $gettext('Enter Huawei Cloud AccessKeyId') },
    {
      key: 'sk',
      label: 'SecretAccessKey',
      placeholder: $gettext('Enter Huawei Cloud SecretAccessKey'),
      secret: true,
    },
  ],
  westcn: [
    { key: 'sk', label: 'Username', placeholder: $gettext('Enter West.cn Username') },
    {
      key: 'ak',
      label: 'API Password',
      placeholder: $gettext('Enter West.cn API Password'),
      secret: true,
    },
  ],
  cloudflare: [
    {
      key: 'ak',
      label: 'API Key',
      placeholder: $gettext('Enter Cloudflare API Key'),
      secret: true,
    },
  ],
  gcore: [
    { key: 'ak', label: 'API Key', placeholder: $gettext('Enter G-Core API Key'), secret: true },
  ],
  porkbun: [
    { key: 'ak', label: 'API Key', placeholder: $gettext('Enter Porkbun API Key') },
    {
      key: 'sk',
      label: 'Secret Key',
      placeholder: $gettext('Enter Porkbun Secret Key'),
      secret: true,
    },
  ],
  namesilo: [
    {
      key: 'ak',
      label: 'API Token',
      placeholder: $gettext('Enter NameSilo API Token'),
      secret: true,
    },
  ],
  cloudns: [
    {
      key: 'ak',
      label: 'Auth ID',
      extra: $gettext('Enter ClouDNS Auth ID (use Sub Auth ID by adding sub-prefix)'),
    },
    {
      key: 'sk',
      label: 'Auth Password',
      placeholder: $gettext('Enter ClouDNS Auth Password'),
      secret: true,
    },
  ],
})

function CredentialFields() {
  const type = Form.useWatch('type')

  return credentialFields()[type]?.map(({ key, label, placeholder, extra, secret }) => (
    <Form.Item
      key={key}
      name={['data', key]}
      label={label}
      extra={extra}
      rules={[{ required: true }]}
    >
      {secret ? (
        <PasswordInput generate={false} placeholder={placeholder} />
      ) : (
        <Input placeholder={placeholder} />
      )}
    </Form.Item>
  ))
}
