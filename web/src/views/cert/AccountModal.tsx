import { Form, Input, Select } from 'antd'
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

interface Model {
  ca: string
  email: string
  key_type: string
  kid: string
  hmac_encoded: string
}

interface AccountFormProps extends Pick<CredentialModalProps, 'editItem' | 'onCreated'> {
  onClose: () => void
}

function AccountForm({ editItem, onCreated, onClose }: AccountFormProps) {
  const { caProviders } = use(CertContext)
  const [form] = Form.useForm<Model>()
  const initialCA = editItem?.ca ?? 'letsencrypt'
  const ca = Form.useWatch('ca', form) ?? initialCA
  const sameCA = ca === editItem?.ca
  const provider = caProviders.find((item) => item.value === ca)
  const algorithms = [...(provider?.algorithms ?? [])]
  // 已下线的密钥可保留在原账户上，不能用于新注册
  if (sameCA && !algorithms.some((item) => item.value === editItem.key_type)) {
    algorithms.unshift({
      label: $gettext('Keep existing key (%{ type })', { type: editItem.key_type }),
      value: editItem.key_type,
    })
  }

  // 切换 CA 时清空 EAB，切回原账户时恢复原算法
  const accountFields = (value: string) => ({
    key_type:
      value === editItem?.ca
        ? editItem.key_type
        : caProviders.find((item) => item.value === value)?.algorithms[0]?.value,
    kid: '',
    hmac_encoded: '',
  })

  const handleSubmit = async () => {
    const values: Model = form.getFieldsValue(true)
    const { ca, email, key_type } = values
    // 仅修改邮箱时省略算法，避免旧表单换回已轮换的密钥
    const data = sameCA
      ? { ca, email, key_type: key_type === editItem.key_type ? undefined : key_type }
      : values
    const created = editItem
      ? await cert.accountUpdate(editItem.id, data)
      : await cert.accountCreate(values)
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
      initialValues={{ ca: initialCA, email: editItem?.email ?? '', ...accountFields(initialCA) }}
    >
      <Form.Item
        name="ca"
        label={$gettext('CA')}
        rules={[{ required: true }]}
        extra={$gettext(
          "Google is not accessible in mainland China, other CAs depend on network conditions, recommend using Let's Encrypt or LiteSSL",
        )}
      >
        <Select
          options={caProviders}
          onChange={(value) => form.setFieldsValue(accountFields(value))}
        />
      </Form.Item>
      {!sameCA && eabProviders.includes(ca) && <EabFields />}
      <Form.Item name="email" label={$gettext('Email')} rules={[{ required: true, type: 'email' }]}>
        <Input placeholder={$gettext('Enter email address')} />
      </Form.Item>
      <Form.Item
        name="key_type"
        label={$gettext('Account Key Type')}
        rules={[{ required: true }]}
        extra={
          sameCA
            ? $gettext(
                'Changing the account key type replaces the current key. Existing certificates remain valid.',
              )
            : $gettext('This key signs ACME requests. Each certificate has its own key.')
        }
      >
        <Select options={algorithms} />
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
