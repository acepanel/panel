import { FolderAddOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Form, Input, InputNumber, Select, Space, Switch, Typography } from 'antd'
import { useState, type ReactNode } from 'react'

import systemctl from '@/api/panel/systemctl'
import DynamicTags from '@/components/common/DynamicTags'
import PairInput from '@/components/common/PairInput'
import PathPicker from '@/components/common/PathPicker'
import PathSelector from '@/components/common/PathSelector'
import SuggestInput from '@/components/common/SuggestInput'
import FormGrid from '@/components/system/FormGrid'
import { $gettext } from '@/utils/gettext'

import { absolutePath, buildCommand, currentRuntime } from './command'
import { CommandInput, renderDescribed, UserField, type CommandInputProps } from './fields'
import { defaultProjectDir } from './shared'

/** 所在页签没有渲染时也能取到值 */
const useFieldValue = (name: 'name' | 'root_dir' | 'working_dir'): string =>
  Form.useWatch(name, { preserve: true }) ?? ''

interface SectionProps {
  title: string
  description?: string
  children: ReactNode
}

function Section({ title, description, children }: SectionProps) {
  return (
    <section>
      <Typography.Title level={5}>{title}</Typography.Title>
      {description && <Typography.Paragraph type="secondary">{description}</Typography.Paragraph>}
      <FormGrid columns={2}>{children}</FormGrid>
    </section>
  )
}

export function BasicFields({ type }: { type: string }) {
  const rootDir = useFieldValue('root_dir')

  return (
    <>
      <FormGrid columns={2}>
        <Form.Item
          name="name"
          label={$gettext('Project Name')}
          rules={[{ required: true }]}
          extra={$gettext('Project name, used as service identifier')}
        >
          <Input />
        </Form.Item>
        <Form.Item name="description" label={$gettext('Description')}>
          <Input placeholder={$gettext('Project description')} />
        </Form.Item>
      </FormGrid>
      <Form.Item name="root_dir" label={$gettext('Project Directory')} rules={[{ required: true }]}>
        <PathPicker
          dir
          fallback={defaultProjectDir}
          placeholder={$gettext('Project root directory')}
        />
      </Form.Item>
      <Form.Item
        name="working_dir"
        label={$gettext('Working Directory')}
        extra={$gettext('Working directory (optional, defaults to project directory)')}
      >
        <PathPicker dir fallback={rootDir || defaultProjectDir} />
      </Form.Item>
      <Form.Item name="exec_start" label={$gettext('Start Command')} rules={[{ required: true }]}>
        <StartCommand type={type} />
      </Form.Item>
      <Form.Item name="environments" label={$gettext('Environment Variables')}>
        <PairInput
          keyPlaceholder={$gettext('Variable name')}
          valuePlaceholder={$gettext('Variable value')}
        />
      </Form.Item>
    </>
  )
}

interface StartCommandProps extends Pick<CommandInputProps, 'id' | 'value' | 'onChange'> {
  type: string
}

/** 选择文件后按项目类型生成启动命令 */
function StartCommand({ type, ...props }: StartCommandProps) {
  const { value = '', onChange } = props
  const rootDir = useFieldValue('root_dir')
  const workingDir = useFieldValue('working_dir')
  // 工作目录的缺省值与后端一致
  const workDir = absolutePath(workingDir.trim() || rootDir.trim())

  return (
    <CommandInput
      {...props}
      path={workDir}
      onSelect={(file) =>
        onChange?.(buildCommand(type, currentRuntime(type, value), file, workDir))
      }
    />
  )
}

/** 留空时采用的 systemd 缺省值 */
const systemdDefault = (value: string) => `${$gettext('Default')}: ${value}`

export function RuntimeFields() {
  return (
    <>
      <FormGrid columns={2}>
        <UserField placeholder={systemdDefault('root')} />
        <Form.Item name="restart" label={$gettext('Restart Strategy')}>
          <Select
            options={[
              { label: $gettext('No restart'), value: 'no' },
              { label: $gettext('Always restart'), value: 'always' },
              { label: $gettext('Restart on failure'), value: 'on-failure' },
              { label: $gettext('Restart on abnormal'), value: 'on-abnormal' },
              { label: $gettext('Restart on abort'), value: 'on-abort' },
              { label: $gettext('Restart on success'), value: 'on-success' },
            ]}
          />
        </Form.Item>
        <Form.Item name="restart_sec" label={$gettext('Restart Interval')}>
          <Input placeholder={systemdDefault('100ms')} />
        </Form.Item>
        <Form.Item name="restart_max" label={$gettext('Max Restarts')}>
          <InputNumber className="w-full" min={1} max={100} placeholder={systemdDefault('5')} />
        </Form.Item>
        <Form.Item name="timeout_start_sec" label={$gettext('Start Timeout (s)')}>
          <InputNumber className="w-full" min={1} max={3600} placeholder={systemdDefault('90')} />
        </Form.Item>
        <Form.Item name="timeout_stop_sec" label={$gettext('Stop Timeout (s)')}>
          <InputNumber className="w-full" min={1} max={3600} placeholder={systemdDefault('90')} />
        </Form.Item>
      </FormGrid>
      <DependencyFields />
    </>
  )
}

function DependencyFields() {
  const { data, isFetching } = useQuery({
    queryKey: ['systemctl', 'units'],
    queryFn: () => systemctl.units(),
  })
  const options = (data ?? []).map((unit: { name: string; description: string }) => ({
    label: unit.name,
    value: unit.name,
    description: unit.description,
  }))

  const fields = [
    {
      name: 'requires',
      label: $gettext('Requires'),
      extra: $gettext('Strong dependencies, service will fail if these are not available'),
    },
    {
      name: 'wants',
      label: $gettext('Wants'),
      extra: $gettext('Weak dependencies, service will still start if these fail'),
    },
    {
      name: 'after',
      label: $gettext('After'),
      extra: $gettext('Start this service after the specified services'),
    },
    {
      name: 'before',
      label: $gettext('Before'),
      extra: $gettext('Start this service before the specified services'),
    },
  ]

  return (
    <Section
      title={$gettext('Dependencies')}
      description={$gettext(
        'Configure service dependencies to control startup order. Common services: network.target, mysqld.service, postgresql.service, redis.service',
      )}
    >
      {fields.map((field) => (
        <Form.Item key={field.name} {...field}>
          <Select
            mode="multiple"
            loading={isFetching}
            options={options}
            showSearch={{ optionFilterProp: ['label', 'description'] }}
            optionRender={renderDescribed}
            placeholder={$gettext('Search by name or description')}
          />
        </Form.Item>
      ))}
    </Section>
  )
}

export function LimitFields() {
  return (
    <>
      <Section title={$gettext('Resource Limits')}>
        <Form.Item
          name="memory_limit"
          label={$gettext('Memory Limit (MB)')}
          extra={$gettext('Set to 0 to disable memory limit')}
        >
          <InputNumber
            className="w-full"
            min={0}
            max={1024000}
            placeholder={$gettext('0 means no limit')}
          />
        </Form.Item>
        <Form.Item
          name="cpu_quota"
          label={$gettext('CPU Quota')}
          extra={$gettext('100% = 1 CPU core, 200% = 2 cores')}
        >
          <Input placeholder={$gettext('e.g., 50% or 200%')} />
        </Form.Item>
      </Section>
      <Section title={$gettext('Privilege Control')}>
        <Alert
          showIcon
          type="warning"
          className="col-span-full mb-4"
          title={$gettext(
            'Security settings can enhance service isolation but may affect functionality. Please test thoroughly before enabling.',
          )}
        />
        <Form.Item name="no_new_privileges" label={$gettext('No New Privileges')}>
          <Switch />
        </Form.Item>
        <Form.Item name="protect_tmp" label={$gettext('Protect /tmp')}>
          <Switch />
        </Form.Item>
        <Form.Item name="protect_home" label={$gettext('Protect /home')}>
          <Switch />
        </Form.Item>
        <Form.Item
          name="protect_system"
          label={$gettext('Protect System')}
          extra={$gettext(
            'true: /usr, /boot read-only; full: + /etc read-only; strict: entire filesystem read-only',
          )}
        >
          <Select
            options={[
              { label: $gettext('Disabled'), value: '' },
              { label: 'true', value: 'true' },
              { label: 'full', value: 'full' },
              { label: 'strict', value: 'strict' },
            ]}
          />
        </Form.Item>
      </Section>
      <Section title={$gettext('Path Access Control')}>
        <Form.Item
          name="read_write_paths"
          label={$gettext('Read-Write Paths')}
          extra={$gettext('Paths that the service can read and write to')}
        >
          <PathTags />
        </Form.Item>
        <Form.Item
          name="read_only_paths"
          label={$gettext('Read-Only Paths')}
          extra={$gettext('Paths that the service can only read from')}
        >
          <PathTags />
        </Form.Item>
      </Section>
    </>
  )
}

export function LogFields() {
  const name = useFieldValue('name')
  const outputOptions = (file: string) => [
    { label: 'journal', value: 'journal' },
    { label: 'syslog', value: 'syslog' },
    { label: 'kmsg', value: 'kmsg' },
    { label: 'null', value: 'null' },
    { label: $gettext('File (append)'), value: `append:/var/log/${file}` },
    { label: $gettext('File (truncate)'), value: `truncate:/var/log/${file}` },
  ]

  return (
    <>
      <Section title={$gettext('Logs')}>
        <Form.Item name="standard_output" label={$gettext('Standard Output')}>
          <SuggestInput
            options={outputOptions(`${name}.log`)}
            placeholder={systemdDefault('journal')}
          />
        </Form.Item>
        <Form.Item name="standard_error" label={$gettext('Standard Error')}>
          <SuggestInput
            options={outputOptions(`${name}-error.log`)}
            placeholder={systemdDefault($gettext('Standard Output'))}
          />
        </Form.Item>
      </Section>
      <Section title={$gettext('Other')}>
        <Form.Item name="exec_start_pre" label={$gettext('Pre-start Command')}>
          <Input placeholder={$gettext('Command to run before starting (optional)')} />
        </Form.Item>
        <Form.Item name="exec_start_post" label={$gettext('Post-start Command')}>
          <Input placeholder={$gettext('Command to run after starting (optional)')} />
        </Form.Item>
        <Form.Item name="exec_stop" label={$gettext('Stop Command')}>
          <Input placeholder={$gettext('Custom stop command (optional)')} />
        </Form.Item>
        <Form.Item name="exec_reload" label={$gettext('Reload Command')}>
          <Input placeholder={$gettext('Custom reload command (optional)')} />
        </Form.Item>
      </Section>
    </>
  )
}

interface PathTagsProps {
  value?: string[]
  onChange?: (value: string[]) => void
}

/** 可手填也可逐个浏览添加的目录列表 */
function PathTags({ value = [], onChange }: PathTagsProps) {
  const [open, setOpen] = useState(false)
  const rootDir = useFieldValue('root_dir')

  return (
    <>
      <Space.Compact block>
        <DynamicTags value={value} onChange={onChange} tokenSeparators={['\n']} />
        <Button
          icon={<FolderAddOutlined />}
          title={$gettext('Select Directory')}
          onClick={() => setOpen(true)}
        />
      </Space.Compact>
      <PathSelector
        open={open}
        onOpenChange={setOpen}
        path={rootDir || defaultProjectDir}
        dir
        onSelect={(path) => {
          if (!value.includes(path)) onChange?.([...value, path])
        }}
      />
    </>
  )
}
