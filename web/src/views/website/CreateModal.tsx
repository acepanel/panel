import { useQuery } from '@tanstack/react-query'
import { Collapse, Form, Input, Select } from 'antd'
import { useRef, useState } from 'react'

import home from '@/api/panel/home'
import setting from '@/api/panel/setting'
import website from '@/api/panel/website'
import ListInput from '@/components/common/ListInput'
import PasswordInput from '@/components/common/PasswordInput'
import PathPicker from '@/components/common/PathPicker'
import AppModal from '@/components/system/AppModal'
import FormGrid from '@/components/system/FormGrid'
import LoadError from '@/components/system/LoadError'
import ModalFooter from '@/components/system/ModalFooter'
import { generateRandomString } from '@/utils/common'
import { joinPath } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'
import { requiredList } from '@/utils/rules'
import { notifyWebsiteCreated } from '@/utils/website'

import TypeField from './TypeField'
import { toDatabaseName } from './websiteTypes'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 列表当前筛选的类型 */
  type: string
}

export default function CreateModal({ open, onOpenChange, type }: Props) {
  const [lastType, setLastType] = useState('proxy')

  return (
    <AppModal open={open} onOpenChange={onOpenChange} title={$gettext('Create Website')}>
      <CreateForm
        defaultType={type === 'all' ? lastType : type}
        onTypeChange={setLastType}
        onClose={() => onOpenChange(false)}
      />
    </AppModal>
  )
}

const defaultModel = () => ({
  name: '',
  listens: ['80'],
  domains: [''],
  path: '',
  db_type: '0',
  db_name: '',
  db_user: '',
  db_password: '',
  remark: '',
  proxy: '',
})

type Model = ReturnType<typeof defaultModel> & {
  /** 未选过时为 undefined，取已装的最高版本，清空后为 null */
  php?: number | null
}

/** 去掉通配符前缀和端口 */
const toWebsiteName = (domain = '') => domain.replace(/^\*\./, '').replace(/:\d+$/, '')

interface CreateFormProps {
  defaultType: string
  onTypeChange: (type: string) => void
  onClose: () => void
}

function CreateForm({ defaultType, onTypeChange, onClose }: CreateFormProps) {
  const [form] = Form.useForm<Model>()
  const [type, setType] = useState(defaultType)
  const isPhp = type === 'php'
  const {
    data: environment,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ['home', 'installedEnvironment'],
    queryFn: () => muteAlert(() => home.installedEnvironment()),
    enabled: isPhp,
  })
  const versions: { label: string; value: number }[] = environment?.php ?? []
  const latest = versions.length > 0 ? Math.max(...versions.map(({ value }) => value)) : null
  const selectedPhp = (php: Model['php']) => (php === undefined ? latest : php)

  // 手动填写过的字段不再跟随域名，清空后恢复
  const edited = useRef(new Set<string>())

  const handleChange = (changed: Partial<Model>) => {
    for (const [key, value] of Object.entries(changed)) {
      if (value) edited.current.add(key)
      else edited.current.delete(key)
    }
    const follow = (key: 'name' | 'db_name' | 'db_user', value: string) => {
      if (!(key in changed) && !edited.current.has(key)) form.setFieldValue(key, value)
    }
    follow('name', toWebsiteName(form.getFieldValue(['domains', 0])))
    if (form.getFieldValue('db_type') === '0') return
    const database = toDatabaseName(form.getFieldValue('name'))
    follow('db_name', database)
    follow('db_user', database)
    if (changed.db_type && !form.getFieldValue('db_password')) {
      form.setFieldValue('db_password', generateRandomString(16))
    }
  }

  const handleSubmit = async () => {
    const values: Model = form.getFieldsValue(true)
    const { warnings } = await website.create({
      ...values,
      type,
      php: isPhp ? selectedPhp(values.php) : null,
      db: isPhp && values.db_type !== '0',
      domains: values.domains.filter(Boolean),
      // 未配置证书时不能监听 443
      listens: values.listens.filter((port) => port && port !== '443'),
    })
    void queryClient.invalidateQueries({ queryKey: ['website'] })
    notifyWebsiteCreated(values.name, warnings)
    onClose()
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={defaultModel()}
      onValuesChange={handleChange}
    >
      <TypeField
        value={type}
        onChange={(value) => {
          setType(value)
          onTypeChange(value)
        }}
      />
      <FormGrid columns={2}>
        <Form.Item name="domains" label={$gettext('Domain')} rules={[requiredList()]}>
          <ListInput min={1} placeholder="example.com" />
        </Form.Item>
        <Form.Item name="listens" label={$gettext('Port')} rules={[requiredList()]}>
          <ListInput min={1} placeholder="80" />
        </Form.Item>
      </FormGrid>
      {type === 'proxy' && (
        <Form.Item name="proxy" label={$gettext('Proxy Target')} rules={[{ required: true }]}>
          <Input placeholder="http://127.0.0.1:3000" />
        </Form.Item>
      )}
      <Form.Item
        name="name"
        label={$gettext('Name')}
        rules={[{ required: true }]}
        extra={$gettext('Unique name, letters, digits, dot, underscore and hyphen only')}
      >
        <Input />
      </Form.Item>
      {isPhp && error && (
        <div className="mb-6">
          <LoadError error={error} onRetry={refetch} />
        </div>
      )}
      {isPhp && !error && (
        <>
          <FormGrid columns={2}>
            <Form.Item
              name="php"
              label={$gettext('PHP Version')}
              normalize={(value) => value ?? null}
              getValueProps={(value) => ({ value: selectedPhp(value) })}
            >
              <Select
                allowClear
                options={versions}
                loading={isLoading}
                placeholder={$gettext('Select PHP Version')}
              />
            </Form.Item>
            <Form.Item name="db_type" label={$gettext('Database')}>
              <Select
                // 选项加载完之前不显示原始值
                options={environment?.db ?? [{ label: '', value: '0' }]}
                loading={isLoading}
                placeholder={$gettext('Select Database')}
              />
            </Form.Item>
          </FormGrid>
          <DatabaseFields />
        </>
      )}
      <Collapse
        items={[
          {
            key: 'advanced',
            label: $gettext('Advanced Settings'),
            children: (
              <>
                {type !== 'proxy' && <DirectoryField />}
                <Form.Item name="remark" label={$gettext('Remark')} className="mb-0">
                  <Input.TextArea />
                </Form.Item>
              </>
            ),
          },
        ]}
      />
      <ModalFooter
        okText={$gettext('Create')}
        okButtonProps={{ disabled: isPhp && !environment }}
        onOk={handleSubmit}
        onCancel={onClose}
      />
    </Form>
  )
}

function DatabaseFields() {
  const type = Form.useWatch('db_type')
  if (!type || type === '0') return null

  return (
    <FormGrid columns={3}>
      <Form.Item name="db_name" label={$gettext('Database Name')} rules={[{ required: true }]}>
        <Input />
      </Form.Item>
      <Form.Item name="db_user" label={$gettext('Database User')} rules={[{ required: true }]}>
        <Input />
      </Form.Item>
      <Form.Item
        name="db_password"
        label={$gettext('Database Password')}
        rules={[{ required: true }]}
      >
        <PasswordInput />
      </Form.Item>
    </FormGrid>
  )
}

function DirectoryField() {
  const name = Form.useWatch('name') ?? ''
  const { data } = useQuery({ queryKey: ['setting', 'list'], queryFn: () => setting.list() })

  return (
    <Form.Item
      name="path"
      label={$gettext('Directory')}
      extra={$gettext(
        'Website root directory (if left empty, defaults to website directory/website name/public)',
      )}
    >
      <PathPicker
        dir
        fallback={data?.website_path ?? '/opt/ace'}
        placeholder={data && name && joinPath(data.website_path, `${name}/public`)}
      />
    </Form.Item>
  )
}
