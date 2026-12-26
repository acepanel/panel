import { Form, Input, InputNumber, Segmented, Select, Space } from 'antd'
import { useState } from 'react'

import storage from '@/api/panel/backup-storage'
import PasswordInput from '@/components/common/PasswordInput'
import AppModal from '@/components/system/AppModal'
import FormGrid from '@/components/system/FormGrid'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { toOptions } from '@/utils/options'
import { queryClient } from '@/utils/query'

import { storageListKey } from './backups'
import { endpointOf, matchProvider, presetOf, s3Providers, type S3Provider } from './s3-providers'

interface StorageModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 修改时传入的列表行 */
  editItem?: any
}

export default function StorageModal({ open, onOpenChange, editItem }: StorageModalProps) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      title={
        editItem ? [$gettext('Edit Storage'), editItem.name].join(' - ') : $gettext('Add Storage')
      }
    >
      <StorageForm editItem={editItem} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

const defaultInfo = {
  access_key: '',
  secret_key: '',
  style: 'virtual-hosted',
  region: 'us-east-1',
  endpoint: '',
  scheme: 'https',
  bucket: '',
  url: '',
  host: '',
  port: 22,
  username: '',
  password: '',
  private_key: '',
  path: '',
}

const fromItem = (item?: any) => {
  const info: typeof defaultInfo = { ...defaultInfo, ...item?.info }
  const matched = matchProvider(info)
  return {
    type: (item?.type ?? 's3') as string,
    name: (item?.name ?? '') as string,
    info,
    // 服务商只用于填充 S3 字段，不提交也不存储
    provider: matched?.provider.key ?? 'custom',
    region: matched?.region ?? null,
    // 后端不存 SFTP 认证方式，按私钥是否为空推断
    auth: info.private_key ? 'private_key' : 'password',
  }
}

type Model = ReturnType<typeof fromItem>

const toPayload = ({ type, name, info, auth }: Model) => {
  if (type !== 'sftp') return { type, name, info }
  // 只提交当前认证方式的凭据
  const unused = auth === 'password' ? 'private_key' : 'password'
  return { type, name, info: { ...info, [unused]: '' } }
}

const required = [{ required: true }]

function StorageForm({ editItem, onClose }: { editItem?: any; onClose: () => void }) {
  const [form] = Form.useForm<Model>()

  const handleSubmit = async () => {
    const values: Model = form.getFieldsValue(true)
    if (editItem) await storage.update(editItem.id, toPayload(values))
    else await storage.create(toPayload(values))
    void queryClient.invalidateQueries({ queryKey: storageListKey })
    message.success(editItem ? $gettext('Saved successfully') : $gettext('Created successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={fromItem(editItem)}>
      <FormGrid columns={2}>
        <Form.Item name="type" label={$gettext('Type')}>
          <Segmented
            block
            options={[
              { label: 'S3', value: 's3' },
              { label: 'SFTP', value: 'sftp' },
              { label: 'WebDAV', value: 'webdav' },
            ]}
          />
        </Form.Item>
        <Form.Item name="name" label={$gettext('Name')} rules={required}>
          <Input placeholder={$gettext('Enter storage name')} />
        </Form.Item>
        <TypeFields />
      </FormGrid>
      <ModalFooter
        okText={editItem ? undefined : $gettext('Add')}
        onOk={handleSubmit}
        onCancel={onClose}
      />
    </Form>
  )
}

function TypeFields() {
  const type = Form.useWatch('type')

  if (type === 's3') return <S3Fields />
  if (type === 'sftp') return <SftpFields />
  if (type === 'webdav') return <WebdavFields />
  return null
}

function S3Fields() {
  const form = Form.useFormInstance<Model>()
  const providerKey = Form.useWatch('provider')
  const providers = s3Providers()
  const provider = providers.find(({ key }) => key === providerKey)
  const [accessKey, secretKey] = provider?.keys ?? [$gettext('Access Key'), $gettext('Secret Key')]
  // 服务商的存储桶带域名后缀，单独占一行
  const fullRow = provider && 'col-span-full'

  return (
    <>
      <Form.Item name="provider" label={$gettext('Provider')}>
        <Select
          options={[
            { label: $gettext('Custom'), value: 'custom' },
            ...providers.map(({ key, name }) => ({ label: name, value: key })),
          ]}
          onChange={() => form.setFieldValue('region', null)}
        />
      </Form.Item>
      {provider ? (
        <Form.Item name="region" label={$gettext('Region')} rules={required}>
          <RegionSelect key={provider.key} provider={provider} />
        </Form.Item>
      ) : (
        <CustomFields />
      )}
      <Form.Item name={['info', 'access_key']} label={accessKey} rules={required}>
        <Input placeholder={$gettext('Enter %{ name }', { name: accessKey })} />
      </Form.Item>
      <Form.Item name={['info', 'secret_key']} label={secretKey} rules={required}>
        <PasswordInput
          generate={false}
          placeholder={$gettext('Enter %{ name }', { name: secretKey })}
        />
      </Form.Item>
      <Form.Item
        required
        label={$gettext('Bucket')}
        extra={provider?.bucketHint}
        className={fullRow}
      >
        <BucketInput provider={provider} />
      </Form.Item>
      <Form.Item name={['info', 'path']} label={$gettext('Path')} className={fullRow}>
        <Input placeholder={$gettext('Enter path (optional)')} />
      </Form.Item>
    </>
  )
}

/** 不在预置服务商里的 S3 兼容存储 */
function CustomFields() {
  return (
    <>
      <Form.Item name={['info', 'region']} label={$gettext('Region')}>
        <Input placeholder={$gettext('Enter region (e.g., us-east-1)')} />
      </Form.Item>
      <Form.Item name={['info', 'endpoint']} label={$gettext('Endpoint')} rules={required}>
        <Input placeholder={$gettext('Enter endpoint URL')} />
      </Form.Item>
      <div className="grid grid-cols-2 gap-x-6">
        <Form.Item name={['info', 'scheme']} label={$gettext('Scheme')}>
          <Select
            options={[
              { label: 'HTTPS', value: 'https' },
              { label: 'HTTP', value: 'http' },
            ]}
          />
        </Form.Item>
        <Form.Item name={['info', 'style']} label={$gettext('Style')}>
          <Select
            options={[
              { label: 'Virtual Hosted', value: 'virtual-hosted' },
              { label: 'Path', value: 'path' },
            ]}
          />
        </Form.Item>
      </div>
    </>
  )
}

interface RegionSelectProps {
  id?: string
  value?: string | null
  onChange?: (value: string) => void
  provider: S3Provider
}

/** 可从列表选择，也可输入列表之外的地域 */
function RegionSelect({ id, value, onChange, provider }: RegionSelectProps) {
  const form = Form.useFormInstance<Model>()
  const [keyword, setKeyword] = useState('')
  const typed = keyword.trim()
  // 有匹配时不列出输入片段，否则回车会选中片段
  const listed = provider.regions.some((region) => region.includes(typed.toLowerCase()))
  const regions = listed ? provider.regions : [...provider.regions, typed]

  return (
    <Select
      id={id}
      value={value}
      // 不用 tags 模式，其回车会选中输入片段而非匹配的地域
      showSearch={{ onSearch: setKeyword }}
      options={toOptions(regions)}
      placeholder={$gettext('Select a region or enter a region ID')}
      onChange={(region) => {
        onChange?.(region)
        form.setFieldsValue({ info: presetOf(provider, region) })
      }}
    />
  )
}

/** 选定服务商后在两侧拼出完整地址 */
function BucketInput({ provider }: { provider?: S3Provider }) {
  const region = Form.useWatch('region') ?? `<${$gettext('Region')}>`
  const host = provider && endpointOf(provider, region)
  const input = (
    <Form.Item name={['info', 'bucket']} label={$gettext('Bucket')} noStyle rules={required}>
      <Input className="min-w-32 flex-1" placeholder={$gettext('Enter bucket name')} />
    </Form.Item>
  )
  if (!host) return input

  return (
    <Space.Compact block>
      {provider.style === 'path' && (
        <Space.Addon className="min-w-0 shrink">
          <span className="truncate">{host}/</span>
        </Space.Addon>
      )}
      {input}
      {provider.style === 'virtual-hosted' && (
        <Space.Addon className="min-w-0 shrink">
          <span className="truncate">.{host}</span>
        </Space.Addon>
      )}
    </Space.Compact>
  )
}

function SftpFields() {
  const auth = Form.useWatch('auth')

  return (
    <>
      <Form.Item name={['info', 'host']} label={$gettext('Host')} rules={required}>
        <Input placeholder={$gettext('Enter host')} />
      </Form.Item>
      <Form.Item name={['info', 'port']} label={$gettext('Port')} rules={required}>
        <InputNumber className="w-full" min={1} max={65535} placeholder={$gettext('Enter port')} />
      </Form.Item>
      <Form.Item name={['info', 'username']} label={$gettext('Username')} rules={required}>
        <Input placeholder={$gettext('Enter username')} />
      </Form.Item>
      <Form.Item name="auth" label={$gettext('Auth Type')}>
        <Segmented
          block
          options={[
            { label: $gettext('Password'), value: 'password' },
            { label: $gettext('Private Key'), value: 'private_key' },
          ]}
        />
      </Form.Item>
      {auth === 'password' && (
        <Form.Item name={['info', 'password']} label={$gettext('Password')} rules={required}>
          <PasswordInput generate={false} placeholder={$gettext('Enter password')} />
        </Form.Item>
      )}
      {auth === 'private_key' && (
        <Form.Item
          name={['info', 'private_key']}
          label={$gettext('Private Key')}
          rules={required}
          className="col-span-full"
        >
          <Input.TextArea
            rows={5}
            className="font-mono"
            placeholder={$gettext('Enter private key')}
          />
        </Form.Item>
      )}
      <Form.Item
        name={['info', 'path']}
        label={$gettext('Path')}
        rules={required}
        className={auth === 'private_key' ? 'col-span-full' : undefined}
      >
        <Input placeholder={$gettext('Enter remote path')} />
      </Form.Item>
    </>
  )
}

function WebdavFields() {
  return (
    <>
      <Form.Item
        name={['info', 'url']}
        label={$gettext('URL')}
        rules={required}
        className="col-span-full"
      >
        <Input placeholder={$gettext('Enter WebDAV URL')} />
      </Form.Item>
      <Form.Item name={['info', 'username']} label={$gettext('Username')} rules={required}>
        <Input placeholder={$gettext('Enter username')} />
      </Form.Item>
      <Form.Item name={['info', 'password']} label={$gettext('Password')} rules={required}>
        <PasswordInput generate={false} placeholder={$gettext('Enter password')} />
      </Form.Item>
      <Form.Item name={['info', 'path']} label={$gettext('Path')} className="col-span-full">
        <Input placeholder={$gettext('Enter path (optional)')} />
      </Form.Item>
    </>
  )
}
