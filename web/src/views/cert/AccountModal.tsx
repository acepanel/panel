import { Form, Input, Radio, Select } from 'antd'
import { use } from 'react'

import cert from '@/api/panel/cert'
import PasswordInput from '@/components/common/PasswordInput'
import AppModal from '@/components/system/AppModal'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import { CertContext } from './certContext'
import { accountListKey, type CredentialModalProps } from './certs'
import OptionsGate from './OptionsGate'

export default function AccountModal({ open, onOpenChange, ...props }: CredentialModalProps) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={
        props.editItem
          ? `${$gettext('Edit Account')} - ${props.editItem.email}`
          : $gettext('Create Account')
      }
    >
      <OptionsGate>
        <AccountForm {...props} onClose={() => onOpenChange(false)} />
      </OptionsGate>
    </AppModal>
  )
}

const defaultModel = {
  hmac_encoded: '',
  email: '',
  kid: '',
  key_type: 'P384',
  ca: 'letsencrypt',
}

type Model = typeof defaultModel

// 已下线的密钥类型换成更强的一档
const keyUpgrades: Record<string, string> = { P256: 'P384', '2048': '3072' }

const fromItem = (item: any): Model => ({
  hmac_encoded: item.hmac_encoded,
  email: item.email,
  kid: item.kid,
  key_type: keyUpgrades[item.key_type] ?? item.key_type,
  ca: item.ca,
})

interface AccountFormProps extends Pick<CredentialModalProps, 'editItem' | 'onCreated'> {
  onClose: () => void
}

function AccountForm({ editItem, onCreated, onClose }: AccountFormProps) {
  const { caProviders, algorithms } = use(CertContext)
  const [form] = Form.useForm<Model>()

  const handleSubmit = async () => {
    const values: Model = form.getFieldsValue(true)
    const close = message.loading($gettext('Registering account with CA, please wait patiently'), 0)
    let created
    try {
      if (editItem) await cert.accountUpdate(editItem.id, values)
      else created = await cert.accountCreate(values)
    } finally {
      close()
    }
    // 选项更新后再选中，避免下拉框先显示编号
    await queryClient.invalidateQueries({ queryKey: accountListKey })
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
      <Form.Item
        name="ca"
        label={$gettext('CA')}
        rules={[{ required: true }]}
        extra={$gettext(
          "Google is not accessible in mainland China, other CAs depend on network conditions, recommend using Let's Encrypt or LiteSSL",
        )}
      >
        <Select options={caProviders} />
      </Form.Item>
      <EabFields />
      <Form.Item name="email" label={$gettext('Email')} rules={[{ required: true, type: 'email' }]}>
        <Input placeholder={$gettext('Enter email address')} />
      </Form.Item>
      <Form.Item name="key_type" label={$gettext('Key Type')} rules={[{ required: true }]}>
        <Radio.Group optionType="button" options={algorithms} />
      </Form.Item>
      <ModalFooter
        okText={editItem ? undefined : $gettext('Create')}
        onOk={handleSubmit}
        onCancel={onClose}
      />
    </Form>
  )
}

/** 需要自行到官网申请 EAB 的 CA */
const eabProviders = ['google', 'litessl', 'sslcom']

function EabFields() {
  const ca = Form.useWatch('ca')

  if (!eabProviders.includes(ca)) return null
  return (
    <>
      <Form.Item name="kid" label="KID" rules={[{ required: true }]}>
        <Input placeholder={$gettext('Enter KID')} />
      </Form.Item>
      <Form.Item
        name="hmac_encoded"
        label="HMAC"
        rules={[{ required: true }]}
        extra={$gettext(
          'LiteSSL, Google and SSL.com require obtaining EAB (KID and HMAC) from their official websites first',
        )}
      >
        <PasswordInput generate={false} placeholder={$gettext('Enter HMAC')} />
      </Form.Item>
    </>
  )
}
