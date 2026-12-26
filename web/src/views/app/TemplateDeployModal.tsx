import { useQuery } from '@tanstack/react-query'
import {
  Collapse,
  Form,
  Input,
  InputNumber,
  Segmented,
  Select,
  Spin,
  Switch,
  type FormItemProps,
} from 'antd'
import { useState } from 'react'

import containerApi from '@/api/panel/container'
import templateApi from '@/api/panel/template'
import CommonEditor from '@/components/common/CommonEditor'
import DiffEditor from '@/components/common/DiffEditor'
import PairInput, { type Pair } from '@/components/common/PairInput'
import PasswordInput from '@/components/common/PasswordInput'
import PtyTerminalModal from '@/components/common/PtyTerminalModal'
import AppModal from '@/components/system/AppModal'
import FormGrid from '@/components/system/FormGrid'
import ModalFooter from '@/components/system/ModalFooter'
import { useAsyncPending } from '@/hooks/useAsyncPending'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { toOptions } from '@/utils/options'

import type { Template, TemplateEnvironment } from './types'

type Mode = 'create' | 'update'

interface Deployment {
  mode: Mode
  name: string
  /** 已有编排的目录 */
  path?: string
  autoStart: boolean
  compose: string
  envs: Pair[]
}

interface TemplateDeployModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  template: Template | null
}

export default function TemplateDeployModal({
  open,
  onOpenChange,
  template,
}: TemplateDeployModalProps) {
  const [submitting, run] = useAsyncPending()
  const [upOpen, setUpOpen] = useState(false)
  const [up, setUp] = useState({ name: '', command: '' })

  const handleSubmit = async ({ mode, name, path, autoStart, ...draft }: Deployment) => {
    let dir = path
    if (mode === 'create') {
      // 返回编排目录
      dir = await templateApi.create({ slug: template!.slug, name, ...draft })
      message.success($gettext('Created successfully'))
    } else {
      await containerApi.composeUpdate(name, draft)
      message.success($gettext('Updated successfully'))
    }
    onOpenChange(false)
    if (autoStart && dir) {
      setUp({ name, command: `docker compose -f ${dir}/docker-compose.yml up -d` })
      setUpOpen(true)
    }
  }

  return (
    <>
      <AppModal
        open={open}
        onOpenChange={onOpenChange}
        size="lg"
        title={`${$gettext('Deploy Template')} - ${template?.name}`}
        closable={!submitting}
        keyboard={!submitting}
      >
        {template && (
          <DeployForm
            template={template}
            submitting={submitting}
            onSubmit={(deployment) => run(() => handleSubmit(deployment))}
            onClose={() => onOpenChange(false)}
          />
        )}
      </AppModal>
      <PtyTerminalModal
        open={upOpen}
        onOpenChange={setUpOpen}
        title={`${$gettext('Starting Compose')} - ${up.name}`}
        command={up.command}
      />
    </>
  )
}

interface Draft {
  compose: string
  /** 模板变量 */
  envs: Record<string, string | number | null | undefined>
  /** 模板以外的变量 */
  extras: Pair[]
}

/** 创建与更新各有一份内容，来回切换不丢 */
interface Model {
  autoStart: boolean
  create: Draft & { name: string }
  update: Draft & { target?: string }
}

interface DeployFormProps {
  template: Template
  submitting: boolean
  onSubmit: (deployment: Deployment) => Promise<void>
  onClose: () => void
}

function DeployForm({ template, submitting, onSubmit, onClose }: DeployFormProps) {
  const [form] = Form.useForm<Model>()
  const [mode, setMode] = useState<Mode>('create')
  /** 要更新的编排现有内容，选定后才有 */
  const [original, setOriginal] = useState<string>()
  // 更新时缺省展开，以便核对差异
  const [expanded, setExpanded] = useState({ create: [] as string[], update: ['advanced'] })
  const [filling, run] = useAsyncPending()
  const environments = template.environments ?? []
  const defaults: Draft = {
    compose: template.compose,
    envs: Object.fromEntries(
      environments.map((env) => [env.name, String(env.default ?? '') || undefined]),
    ),
    extras: [],
  }

  const { data: composes, isFetching } = useQuery<{ items: { name: string; path: string }[] }>({
    queryKey: ['container', 'composeList', 1, 1000],
    queryFn: () => containerApi.composeList(1, 1000),
    enabled: mode === 'update',
  })

  // 同名变量取已有编排的值，模板里没有的原样保留
  const handleTarget = async (target: string) => {
    try {
      const { compose, envs } = await containerApi.composeGet(target)
      const pairs: Pair[] = envs ?? []
      const existing = pairs.filter(({ key }) => key in defaults.envs)
      form.setFieldValue('update', {
        target,
        compose: template.compose,
        envs: {
          ...defaults.envs,
          ...Object.fromEntries(existing.map(({ key, value }) => [key, value])),
        },
        extras: pairs.filter(({ key }) => !(key in defaults.envs)),
      })
      setOriginal(compose)
    } catch (error) {
      // 没有原内容可供对比，须重新选择
      form.resetFields([['update', 'target']])
      setOriginal(undefined)
      throw error
    }
  }

  const handleDeploy = () => {
    const { autoStart, create, update }: Model = form.getFieldsValue(true)
    const { compose, envs, extras } = mode === 'create' ? create : update
    const name = mode === 'create' ? create.name : update.target!
    return onSubmit({
      mode,
      name,
      path: composes?.items.find((item) => item.name === name)?.path,
      autoStart,
      compose,
      envs: [
        ...environments.map(({ name }) => ({ key: name, value: String(envs[name] ?? '') })),
        ...extras.filter(({ key }) => key),
      ],
    })
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={{
        autoStart: true,
        create: { ...defaults, name: template.slug },
        update: defaults,
      }}
    >
      <Segmented<Mode>
        className="mb-4"
        value={mode}
        onChange={setMode}
        options={[
          { label: $gettext('Create New Compose'), value: 'create' },
          { label: $gettext('Update Existing Compose'), value: 'update' },
        ]}
      />
      <Spin spinning={filling}>
        <FormGrid columns={2}>
          {mode === 'create' ? (
            <Form.Item
              name={['create', 'name']}
              label={$gettext('Compose Name')}
              rules={[
                {
                  required: true,
                  whitespace: true,
                  message: $gettext('Please enter compose name'),
                },
              ]}
            >
              <Input placeholder={$gettext('Enter compose name')} />
            </Form.Item>
          ) : (
            <Form.Item
              name={['update', 'target']}
              label={$gettext('Select Compose')}
              rules={[{ required: true, message: $gettext('Please select a compose') }]}
            >
              <Select
                showSearch={{ optionFilterProp: 'label' }}
                placeholder={$gettext('Select a compose to update')}
                loading={isFetching}
                options={toOptions(composes?.items.map(({ name }) => name) ?? [])}
                onChange={(name) => run(() => handleTarget(name))}
              />
            </Form.Item>
          )}
          <Form.Item name="autoStart" label={$gettext('Auto Start')}>
            <Switch />
          </Form.Item>
        </FormGrid>
        {(mode === 'create' || original !== undefined) && (
          <>
            <FormGrid columns={2}>
              {environments.map((env) => (
                <Form.Item
                  key={env.name}
                  name={[mode, 'envs', env.name]}
                  label={env.description || env.name}
                  tooltip={env.name}
                  rules={envRules(env)}
                >
                  {envInput(env)}
                </Form.Item>
              ))}
            </FormGrid>
            <Collapse
              activeKey={expanded[mode]}
              onChange={(keys) => setExpanded({ ...expanded, [mode]: keys })}
              items={[
                {
                  key: 'advanced',
                  label: $gettext('Advanced Settings'),
                  children: <AdvancedFields mode={mode} original={original} />,
                },
              ]}
            />
          </>
        )}
      </Spin>
      <ModalFooter
        okText={$gettext('Deploy')}
        okButtonProps={{ disabled: filling }}
        cancelDisabled={submitting}
        onOk={handleDeploy}
        onCancel={onClose}
      />
    </Form>
  )
}

interface AdvancedFieldsProps {
  mode: Mode
  /** 要更新的编排现有内容 */
  original?: string
}

function AdvancedFields({ mode, original = '' }: AdvancedFieldsProps) {
  return (
    <>
      <Form.Item name={[mode, 'compose']} label={$gettext('Compose Content')}>
        {mode === 'create' ? (
          // 按 Ctrl+S 不直接开始部署
          <CommonEditor lang="yaml" height="40vh" onSave={() => {}} />
        ) : (
          <ComposeDiff original={original} />
        )}
      </Form.Item>
      <Form.Item name={[mode, 'extras']} className="mb-0" label={$gettext('Environment Variables')}>
        <PairInput
          keyPlaceholder={$gettext('Variable Name')}
          valuePlaceholder={$gettext('Variable Value')}
        />
      </Form.Item>
    </>
  )
}

interface ComposeDiffProps {
  original: string
  value?: string
  onChange?: (value: string) => void
}

function ComposeDiff({ original, value = '', onChange }: ComposeDiffProps) {
  return (
    <div className="@container">
      <DiffEditor
        lang="yaml"
        height="40vh"
        original={original}
        modified={value}
        onModifiedChange={onChange}
      />
      {/* 窄于 900px 时编辑器改为单栏 */}
      <div className="hidden pt-1 text-text-tertiary @min-[900px]:block">
        {$gettext(
          'Left side shows the original compose, right side shows the new compose. You can edit the right side.',
        )}
      </div>
    </div>
  )
}

function envRules({ type, default: fallback }: TemplateEnvironment): FormItemProps['rules'] {
  if (type !== 'url') {
    return [{ required: fallback == null, message: $gettext('This field is required') }]
  }
  return [
    { required: !fallback, message: $gettext('Please enter URL') },
    {
      validator: async (_, value) => {
        if (value && !URL.canParse(value)) throw new Error($gettext('Please enter a valid URL'))
      },
    },
  ]
}

function envInput({ type, options, default: fallback }: TemplateEnvironment) {
  const placeholder = String(fallback ?? '')

  switch (type) {
    case 'select':
      return (
        <Select
          placeholder={$gettext('Select value')}
          options={Object.entries(options ?? {}).map(([label, value]) => ({ label, value }))}
        />
      )
    case 'number':
      return <InputNumber className="w-full" placeholder={placeholder} />
    case 'port':
      return <InputNumber className="w-full" min={1} max={65535} placeholder={placeholder} />
    case 'password':
      return <PasswordInput placeholder={placeholder} />
    default:
      return <Input placeholder={placeholder} />
  }
}
