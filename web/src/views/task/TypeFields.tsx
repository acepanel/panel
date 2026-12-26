import { useQuery } from '@tanstack/react-query'
import { Collapse, Flex, Form, Input, InputNumber, Segmented, Select, Switch, Tag } from 'antd'

import app from '@/api/panel/app'
import container from '@/api/panel/container'
import CommonEditor from '@/components/common/CommonEditor'
import DynamicInput from '@/components/common/DynamicInput'
import PairInput from '@/components/common/PairInput'
import PathPicker from '@/components/common/PathPicker'
import FormGrid from '@/components/system/FormGrid'
import { $gettext } from '@/utils/gettext'
import { requiredList } from '@/utils/rules'
import {
  databaseTypes,
  namedDatabaseTypes,
  useBackupTargets,
  useBackupTypes,
} from '@/views/backup/hooks/useBackupSources'

import type { Model } from './model'

/** 各类型特有的参数 */
export function TypeFields({ type }: { type: string }) {
  switch (type) {
    case 'shell':
      return (
        <Form.Item
          name="script"
          label={$gettext('Script Content')}
          rules={[{ required: true, whitespace: true }]}
        >
          <CommonEditor lang="shell" height="36vh" />
        </Form.Item>
      )
    case 'url':
      return <UrlFields />
    case 'backup':
      return <BackupFields />
    case 'cutoff':
      return <CutoffFields />
    default:
      return null
  }
}

function UrlFields() {
  const method = Form.useWatch('method')

  return (
    <>
      <div className="grid gap-x-6 md:grid-cols-[1fr_3fr]">
        <Form.Item name="method" label={$gettext('Request Method')}>
          <Select
            options={['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'HEAD'].map((value) => ({
              label: value,
              value,
            }))}
          />
        </Form.Item>
        <Form.Item name="url" label="URL" rules={[{ required: true }]}>
          <Input placeholder="https://example.com" />
        </Form.Item>
      </div>
      {['POST', 'PUT', 'PATCH'].includes(method) && (
        <Form.Item name="body" label={$gettext('Request Body')}>
          <Input.TextArea autoSize={{ minRows: 3, maxRows: 10 }} />
        </Form.Item>
      )}
    </>
  )
}

/** 少用的请求参数，已改过的展开显示 */
export function UrlAdvanced({ initial }: { initial: Model }) {
  const { headers, timeout, retries, insecure } = initial
  const customized = headers.length > 0 || timeout !== 10 || retries > 0 || insecure

  return (
    <Collapse
      defaultActiveKey={customized ? ['advanced'] : []}
      items={[
        {
          key: 'advanced',
          label: $gettext('Advanced Settings'),
          children: (
            <>
              <Form.Item name="headers" label={$gettext('Request Headers')}>
                <PairInput
                  separator=":"
                  keyPlaceholder={$gettext('Header Name')}
                  valuePlaceholder={$gettext('Header Value')}
                />
              </Form.Item>
              <FormGrid columns={3} flush>
                <Form.Item name="timeout" label={$gettext('Timeout (seconds)')}>
                  <InputNumber className="w-full" min={0} />
                </Form.Item>
                <Form.Item name="retries" label={$gettext('Retry Count')}>
                  <InputNumber className="w-full" min={0} />
                </Form.Item>
                <Form.Item name="insecure" label={$gettext('Ignore Certificate')}>
                  <Switch />
                </Form.Item>
              </FormGrid>
            </>
          ),
        },
      ]}
    />
  )
}

function BackupFields() {
  const subType = Form.useWatch('sub_type')
  const installed = useBackupTypes()
  const { websites, storages, databases, databasesLoading } = useBackupTargets(subType)
  const named = namedDatabaseTypes.includes(subType)

  return (
    <>
      <FormGrid columns={2}>
        <Form.Item
          name="sub_type"
          label={$gettext('Backup Type')}
          // 对象不在右侧时独占一行
          className={subType === 'website' || named ? undefined : 'col-span-full'}
        >
          <Select
            options={[
              { label: $gettext('Website'), value: 'website' },
              ...databaseTypes.map(({ name, label }) => ({
                label,
                value: name,
                disabled: !installed.has(name),
              })),
              { label: $gettext('Directory'), value: 'path' },
            ]}
          />
        </Form.Item>
        {subType === 'website' && (
          <TargetSelect
            label={$gettext('Website')}
            placeholder={$gettext('Select Website')}
            options={websites}
          />
        )}
        {named && (
          <TargetSelect
            label={$gettext('Database')}
            placeholder={$gettext('Select Database')}
            options={databases}
            loading={databasesLoading}
          />
        )}
      </FormGrid>
      {subType === 'path' && <DirectoryField />}
      <StorageFields storages={storages} />
      {subType === 'path' && <BackupNameField />}
    </>
  )
}

function CutoffFields() {
  const subType = Form.useWatch('sub_type')
  const { websites, storages } = useBackupTargets(subType)
  const { data: installed } = useQuery({
    queryKey: ['app', 'isInstalled', 'docker,podman'],
    queryFn: () => app.isInstalled('docker,podman'),
  })

  return (
    <>
      <FormGrid columns={2}>
        <Form.Item name="sub_type" label={$gettext('Rotation Type')}>
          <Segmented
            block
            options={[
              { label: $gettext('Website'), value: 'website' },
              { label: $gettext('Container'), value: 'container', disabled: !installed },
            ]}
          />
        </Form.Item>
        {subType === 'website' && (
          <TargetSelect
            label={$gettext('Website')}
            placeholder={$gettext('Select Website')}
            options={websites}
          />
        )}
        {subType === 'container' && <ContainerSelect />}
      </FormGrid>
      <StorageFields storages={storages} />
    </>
  )
}

function ContainerSelect() {
  const { data, isFetching } = useQuery({
    queryKey: ['container', 'containerList', 1, 10000],
    queryFn: () => container.containerList(1, 10000),
  })

  return (
    <TargetSelect
      label={$gettext('Container')}
      placeholder={$gettext('Select Container')}
      options={(data?.items ?? []).map(({ name }: any) => ({ label: name, value: name }))}
      loading={isFetching}
    />
  )
}

interface TargetSelectProps {
  label: string
  placeholder: string
  options: { label: string; value: string }[]
  loading?: boolean
}

function TargetSelect({ label, placeholder, ...props }: TargetSelectProps) {
  return (
    <Form.Item name="targets" label={label} rules={[{ required: true }]}>
      <Select mode="multiple" placeholder={placeholder} {...props} />
    </Form.Item>
  )
}

function DirectoryField() {
  return (
    <Form.Item name="targets" label={$gettext('Directory')} rules={[requiredList()]}>
      <DynamicInput>
        {(item, update) => (
          <PathPicker
            dir
            value={item}
            onChange={update}
            placeholder={$gettext('Enter directory path')}
          />
        )}
      </DynamicInput>
    </Form.Item>
  )
}

function BackupNameField() {
  const form = Form.useFormInstance<Model>()

  // 占位符由后端按各目录替换
  const placeholders = [
    { value: '{name}', label: $gettext('Directory name') },
    { value: '{parent}', label: $gettext('Parent directory name') },
    { value: '{path}', label: $gettext('Full path with / replaced by _') },
  ]

  return (
    <Form.Item
      name="backup_name"
      label={$gettext('Backup Name')}
      extra={
        <Flex vertical gap="small" className="mt-2">
          <Flex wrap align="center" gap="small">
            {placeholders.map(({ value, label }) => (
              <Tag
                key={value}
                className="cursor-pointer hover:opacity-60"
                onClick={() =>
                  form.setFieldValue('backup_name', form.getFieldValue('backup_name') + value)
                }
              >
                {value} {label}
              </Tag>
            ))}
          </Flex>
          {$gettext(
            'Backup files are named "backup name_time". Click a placeholder to add it, each directory must end up with a different backup name.',
          )}
        </Flex>
      }
    >
      <Input placeholder="{name}" />
    </Form.Item>
  )
}

function StorageFields({ storages }: { storages: { label: string; value: number }[] }) {
  const form = Form.useFormInstance<Model>()

  return (
    <FormGrid columns={2}>
      <Form.Item name="storage" label={$gettext('Storage')}>
        <Select
          // 选项加载完之前不显示原始编号
          options={
            storages.length ? storages : [{ label: '', value: form.getFieldValue('storage') }]
          }
          placeholder={$gettext('Select storage')}
        />
      </Form.Item>
      <Form.Item name="keep" label={$gettext('Retention Count')} rules={[{ required: true }]}>
        <InputNumber className="w-full" min={1} />
      </Form.Item>
    </FormGrid>
  )
}
