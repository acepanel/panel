import { useQuery } from '@tanstack/react-query'
import { Checkbox, Form, Input, Radio, Select, Switch } from 'antd'
import { useRef, useState } from 'react'

import home from '@/api/panel/home'
import project from '@/api/panel/project'
import setting from '@/api/panel/setting'
import systemctl from '@/api/panel/systemctl'
import PairInput, { type Pair } from '@/components/common/PairInput'
import PathPicker from '@/components/common/PathPicker'
import AppModal from '@/components/system/AppModal'
import FormGrid from '@/components/system/FormGrid'
import LoadState from '@/components/system/LoadState'
import ModalFooter from '@/components/system/ModalFooter'
import { message, modal } from '@/utils/feedback'
import { getFilename, joinPath } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

import { absolutePath, frameworks, generateCommand, runtimes } from './command'
import { CommandInput, ProxyFields, UserField } from './fields'
import { createProxyWebsite, type ProxyWebsiteForm } from './proxyWebsite'
import { defaultProjectDir, refreshAfterStart, refreshList, typeLabels } from './shared'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 列表当前的类型，为 all 时在表单里选 */
  type: string
}

export default function CreateModal({ open, onOpenChange, type }: Props) {
  const [lastType, setLastType] = useState('general')
  const titles: Record<string, string> = {
    general: $gettext('Create General Project'),
    go: $gettext('Create Go Project'),
    java: $gettext('Create Java Project'),
    nodejs: $gettext('Create Node.js Project'),
    php: $gettext('Create PHP Project'),
    python: $gettext('Create Python Project'),
    dotnet: $gettext('Create .NET Project'),
  }

  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      title={titles[type] ?? $gettext('Create Project')}
    >
      <Content
        selectable={type === 'all'}
        defaultType={type === 'all' ? lastType : type}
        onTypeChange={setLastType}
        onClose={() => onOpenChange(false)}
      />
    </AppModal>
  )
}

interface VersionOption {
  label: string
  value: string | number
}

interface ContentProps {
  /** 类型能否在表单里选 */
  selectable: boolean
  defaultType: string
  onTypeChange: (type: string) => void
  onClose: () => void
}

function Content(props: ContentProps) {
  const environment = useQuery({
    queryKey: ['home', 'installedEnvironment'],
    queryFn: () => muteAlert(() => home.installedEnvironment()),
  })
  const settings = useQuery({
    queryKey: ['setting', 'list'],
    queryFn: () => muteAlert(() => setting.list()),
  })
  if (!environment.data || !settings.data) {
    const failed = [environment, settings].filter(({ error }) => error)
    return (
      <LoadState
        error={failed[0]?.error ?? null}
        onRetry={() => Promise.all(failed.map(({ refetch }) => refetch()))}
      />
    )
  }

  return (
    <CreateForm
      {...props}
      versions={environment.data}
      defaultDir={settings.data.project_path || defaultProjectDir}
    />
  )
}

// 随类型重置的字段
const runtimeDefaults = (versions: VersionOption[] = []) => ({
  version: versions[0]?.value ?? null,
  framework: 'custom',
  mode: 'source',
  entry: '',
})

const defaultModel = (versions?: VersionOption[]) => ({
  name: '',
  root_dir: '',
  exec_start: '',
  user: 'www',
  environments: [] as Pair[],
  autostart: true,
  start: false,
  proxyEnabled: false,
  proxy: { domains: [], port: null } as ProxyWebsiteForm,
  ...runtimeDefaults(versions),
})

type Model = ReturnType<typeof defaultModel>

interface CreateFormProps extends ContentProps {
  /** 各类型已安装的版本 */
  versions: Record<string, VersionOption[]>
  defaultDir: string
}

function CreateForm({
  selectable,
  defaultType,
  onTypeChange,
  versions,
  defaultDir,
  onClose,
}: CreateFormProps) {
  const [form] = Form.useForm<Model>()
  const proxyEnabled = Form.useWatch('proxyEnabled', form)
  const [type, setType] = useState(defaultType)
  const [initial] = useState(() => {
    const model = defaultModel(versions[type])
    return { ...model, exec_start: generateCommand(type, model, defaultDir) }
  })
  // 自动填入的内容，与当前值不同即为手改过
  const generated = useRef(initial.exec_start)
  const filledName = useRef('')

  const updateCommand = (nextType: string, keepEdited: boolean) => {
    const values: Model = form.getFieldsValue(true)
    const previous = generated.current
    const command = generateCommand(nextType, values, defaultDir)
    generated.current = command
    const edited = values.exec_start !== '' && values.exec_start !== previous
    // 没有预设时保留原命令，换了类型则清空
    if (command === previous || (!command && nextType === type) || (keepEdited && edited)) return
    form.setFieldValue('exec_start', command)
  }

  const fillName = (rootDir: string) => {
    const { name }: Model = form.getFieldsValue(true)
    if (name && name !== filledName.current) return
    filledName.current = getFilename(rootDir.trim().replace(/\/+$/, ''))
    form.setFieldValue('name', filledName.current)
  }

  const handleType = (nextType: string) => {
    setType(nextType)
    onTypeChange(nextType)
    form.setFieldsValue(runtimeDefaults(versions[nextType]))
    updateCommand(nextType, true)
  }

  const handleChange = (changed: Partial<Model>) => {
    const { framework = 'custom', mode, root_dir } = changed
    if (framework !== 'custom' || mode) form.setFieldValue('entry', '')
    if (root_dir !== undefined) fillName(root_dir)
    updateCommand(type, 'name' in changed || root_dir !== undefined)
  }

  const handleEntry = (entry: string) => {
    form.setFieldsValue({ framework: 'custom', entry })
    updateCommand(type, false)
  }

  const handleSubmit = async () => {
    const values: Model = form.getFieldsValue(true)
    const { name, root_dir, exec_start, user, autostart, start, proxy } = values
    const environments = values.environments.filter(({ key }) => key.trim())
    const data = await project.create({
      name,
      type,
      root_dir,
      exec_start,
      user,
      ...(environments.length > 0 && { environments }),
    })

    // 项目已建好，后面的步骤失败也关闭弹窗
    const failures: string[] = []
    const attempt = (send: () => Promise<unknown>) =>
      muteAlert(send).catch((error: Error) => failures.push(error.message))
    if (autostart) await attempt(() => systemctl.enable(name))
    if (start) await attempt(() => systemctl.start(name))
    void (start ? refreshAfterStart() : refreshList())
    if (failures.length === 0) {
      message.success($gettext('Project created successfully'))
    } else {
      modal.warning({
        title: $gettext('Project created successfully'),
        content: failures.join('\n'),
        className: 'whitespace-pre-wrap',
      })
    }
    if (proxyEnabled) await createProxyWebsite(data, name, proxy)
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={initial} onValuesChange={handleChange}>
      {/* 各项平分一行 */}
      <div className="grid gap-x-6 lg:auto-cols-fr lg:grid-flow-col">
        {selectable && (
          <Form.Item label={$gettext('Type')}>
            <Select
              value={type}
              options={Object.entries(typeLabels()).map(([value, label]) => ({ value, label }))}
              onChange={handleType}
            />
          </Form.Item>
        )}
        {runtimes[type] && <RuntimeFields type={type} versions={versions[type] ?? []} />}
      </div>
      <DirectoryField defaultDir={defaultDir} />
      <FormGrid columns={2}>
        <Form.Item
          name="name"
          label={$gettext('Project Name')}
          rules={[{ required: true }]}
          extra={$gettext('Project name, used as service identifier')}
        >
          <Input />
        </Form.Item>
        <UserField extra={$gettext('Select www user if no special requirements')} />
      </FormGrid>
      <CommandField type={type} defaultDir={defaultDir} onSelect={handleEntry} />
      <Form.Item name="environments" label={$gettext('Environment Variables')}>
        <PairInput
          keyPlaceholder={$gettext('Variable name')}
          valuePlaceholder={$gettext('Variable value')}
        />
      </Form.Item>
      <FormGrid columns={2}>
        <Form.Item name="autostart" label={$gettext('Autostart')}>
          <Switch />
        </Form.Item>
        <Form.Item
          name="proxyEnabled"
          label={$gettext('Reverse Proxy')}
          extra={$gettext('Automatically create a reverse proxy website for this project')}
        >
          <Switch />
        </Form.Item>
      </FormGrid>
      {proxyEnabled && <ProxyFields />}
      <ModalFooter
        okText={$gettext('Create')}
        onOk={handleSubmit}
        onCancel={onClose}
        extra={
          <Form.Item name="start" valuePropName="checked" noStyle>
            <Checkbox className="self-center">{$gettext('Start after creation')}</Checkbox>
          </Form.Item>
        }
      />
    </Form>
  )
}

function DirectoryField({ defaultDir }: { defaultDir: string }) {
  const name = Form.useWatch('name') ?? ''

  return (
    <Form.Item
      name="root_dir"
      label={$gettext('Project Directory')}
      extra={$gettext('Also used as the working directory of the project')}
    >
      <PathPicker dir fallback={defaultDir} placeholder={joinPath(defaultDir, name)} />
    </Form.Item>
  )
}

function RuntimeFields({ type, versions }: { type: string; versions: VersionOption[] }) {
  const isBinary = Form.useWatch('mode') === 'binary'
  const labels: Record<string, { label: string; placeholder: string }> = {
    go: { label: $gettext('Go Version'), placeholder: $gettext('Select Go Version') },
    java: { label: $gettext('Java Version'), placeholder: $gettext('Select Java Version') },
    nodejs: { label: $gettext('Node.js Version'), placeholder: $gettext('Select Node.js Version') },
    php: { label: $gettext('PHP Version'), placeholder: $gettext('Select PHP Version') },
    python: { label: $gettext('Python Version'), placeholder: $gettext('Select Python Version') },
    dotnet: { label: $gettext('.NET Version'), placeholder: $gettext('Select .NET Version') },
  }

  return (
    <>
      {type === 'go' && (
        <Form.Item name="mode" label={$gettext('Run Mode')}>
          <Radio.Group
            optionType="button"
            options={[
              { label: $gettext('Source Code'), value: 'source' },
              { label: $gettext('Binary'), value: 'binary' },
            ]}
          />
        </Form.Item>
      )}
      {!isBinary && (
        <Form.Item name="version" label={labels[type]?.label}>
          <Select options={versions} placeholder={labels[type]?.placeholder} />
        </Form.Item>
      )}
      {frameworks[type] && (
        <Form.Item name="framework" label={$gettext('Framework')}>
          <Select
            options={[{ label: $gettext('Custom'), value: 'custom' }, ...frameworks[type]]}
            placeholder={$gettext('Select Framework')}
          />
        </Form.Item>
      )}
    </>
  )
}

interface CommandFieldProps {
  type: string
  defaultDir: string
  onSelect: (entry: string) => void
}

function CommandField({ type, defaultDir, onSelect }: CommandFieldProps) {
  const isBinary = Form.useWatch('mode') === 'binary'
  const rootDir: string = Form.useWatch('root_dir') ?? ''

  return (
    <Form.Item
      name="exec_start"
      label={$gettext('Start Command')}
      rules={[{ required: true }]}
      extra={
        runtimes[type] && !isBinary
          ? $gettext('Select the entry file on the right to generate the command')
          : $gettext('Select the executable file on the right as the command')
      }
    >
      <CommandInput
        path={rootDir.trim() ? absolutePath(rootDir.trim()) : defaultDir}
        onSelect={onSelect}
      />
    </Form.Item>
  )
}
