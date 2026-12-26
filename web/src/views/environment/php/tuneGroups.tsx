import { DownOutlined } from '@ant-design/icons'
import { Flex, Form, Input, Select, type SelectProps } from 'antd'
import { createContext, useContext } from 'react'

import php from '@/api/panel/environment/php'
import SuggestInput from '@/components/common/SuggestInput'
import TuneControl from '@/components/common/TuneControl'
import BaseTuneItem, { type TuneItemProps } from '@/components/common/TuneItem'
import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { toOptions } from '@/utils/options'

import { numberMin, sizeMin } from './tune'

/** 改过的字段与原值 */
export const ChangedContext = createContext<Record<string, string>>({})

const jitOptions = () => [
  { label: $gettext('Disabled'), value: 'disable' },
  { label: 'tracing', value: 'tracing' },
  { label: 'function', value: 'function' },
]

// opcache.jit 等价写法，旧版脚本写入 1205
const jitAliases: Record<string, string> = {
  on: 'tracing',
  off: 'disable',
  '1254': 'tracing',
  '1205': 'function',
}

// 按等价选项名显示，值保持原样
const renderJitLabel: SelectProps['labelRender'] = ({ label, value }) =>
  label ?? jitOptions().find((option) => option.value === jitAliases[String(value)])?.label ?? value

const timezones = [...new Set(['UTC', ...Intl.supportedValuesOf('timeZone')])]

/** 参数分组，keys 为请求体字段，用于标出改过的分组 */
export const getTuneGroups = (slug: number) => [
  {
    key: 'general',
    label: $gettext('General'),
    keys: ['short_open_tag', 'date_timezone', 'display_errors', 'error_reporting'],
    fields: (
      <>
        <TuneItem name="short_open_tag" label={$gettext('Short Tag (short_open_tag)')}>
          <Select allowClear options={toOptions(['On', 'Off'])} />
        </TuneItem>
        <TuneItem name="date_timezone" label={$gettext('Timezone (date.timezone)')}>
          <SuggestInput
            filter
            suffix={<DownOutlined />}
            placeholder={$gettext('e.g. Asia/Shanghai')}
            options={toOptions(timezones)}
          />
        </TuneItem>
        <TuneItem name="display_errors" label={$gettext('Display Errors (display_errors)')}>
          <Select allowClear options={toOptions(['On', 'Off'])} />
        </TuneItem>
        <TuneItem name="error_reporting" label={$gettext('Error Reporting (error_reporting)')}>
          <Input placeholder={$gettext('e.g. E_ALL')} />
        </TuneItem>
      </>
    ),
  },
  {
    key: 'disabled_functions',
    label: $gettext('Disabled Functions'),
    keys: ['disable_functions'],
    tip: $gettext(
      'Enter the PHP functions to disable, separated by commas. Common dangerous functions include: exec, shell_exec, system, passthru, proc_open, popen, etc.',
    ),
    fields: (
      <TuneItem
        name="disable_functions"
        label={$gettext('Disabled Functions')}
        className="col-span-full"
      >
        <Input.TextArea rows={8} placeholder={$gettext('e.g. exec,shell_exec,system,passthru')} />
      </TuneItem>
    ),
  },
  {
    key: 'upload',
    label: $gettext('Upload Limits'),
    keys: ['upload_max_filesize', 'post_max_size', 'max_file_uploads', 'memory_limit'],
    tip: $gettext(
      'Adjust PHP file upload limits. post_max_size should be greater than upload_max_filesize.',
    ),
    fields: (
      <>
        <ValueItem
          name="upload_max_filesize"
          label={$gettext('Max Upload Size (upload_max_filesize)')}
          placeholder={$gettext('e.g. 50')}
        />
        <ValueItem
          name="post_max_size"
          label={$gettext('Max POST Size (post_max_size)')}
          placeholder={$gettext('e.g. 50')}
        />
        <ValueItem
          name="max_file_uploads"
          label={$gettext('Max File Uploads (max_file_uploads)')}
          placeholder={$gettext('e.g. 20')}
        />
        <ValueItem
          name="memory_limit"
          label={$gettext('Memory Limit (memory_limit)')}
          placeholder={$gettext('e.g. 256')}
        />
      </>
    ),
  },
  {
    key: 'timeout',
    label: $gettext('Timeout Limits'),
    keys: ['max_execution_time', 'max_input_time', 'max_input_vars'],
    tip: $gettext('Adjust PHP script timeout limits. Values are in seconds, -1 means no limit.'),
    fields: (
      <>
        <ValueItem
          name="max_execution_time"
          label={$gettext('Max Execution Time (max_execution_time)')}
          placeholder={$gettext('e.g. 30')}
        />
        <ValueItem
          name="max_input_time"
          label={$gettext('Max Input Time (max_input_time)')}
          placeholder={$gettext('e.g. 60')}
        />
        <ValueItem
          name="max_input_vars"
          label={$gettext('Max Input Vars (max_input_vars)')}
          placeholder={$gettext('e.g. 1000')}
        />
      </>
    ),
  },
  {
    key: 'performance',
    label: $gettext('Performance Tuning'),
    keys: [
      'pm',
      'pm_max_children',
      'pm_start_servers',
      'pm_min_spare_servers',
      'pm_max_spare_servers',
    ],
    tip: $gettext('Adjust PHP-FPM process manager settings. These settings are in php-fpm.conf.'),
    fields: (
      <>
        <TuneItem name="pm" label={$gettext('Process Manager (pm)')}>
          <Select options={toOptions(['dynamic', 'static', 'ondemand'])} />
        </TuneItem>
        <ValueItem
          name="pm_max_children"
          label={$gettext('Max Children (pm.max_children)')}
          placeholder={$gettext('e.g. 30')}
        />
        <DynamicPoolFields />
      </>
    ),
  },
  {
    key: 'opcache',
    label: 'OPcache',
    keys: [
      'opcache_memory_consumption',
      'opcache_interned_strings_buffer',
      'opcache_max_accelerated_files',
      'opcache_revalidate_freq',
      'opcache_jit',
      'opcache_jit_buffer_size',
    ],
    tip: $gettext('Adjust OPcache and JIT settings. The tracing JIT mode is recommended.'),
    fields: (
      <>
        <ValueItem
          name="opcache_memory_consumption"
          label={$gettext('Memory Size (opcache.memory_consumption)')}
          placeholder={$gettext('e.g. 256')}
          suffix="MB"
        />
        <ValueItem
          name="opcache_interned_strings_buffer"
          label={$gettext('Interned Strings Buffer (opcache.interned_strings_buffer)')}
          placeholder={$gettext('e.g. 32')}
          suffix="MB"
        />
        <ValueItem
          name="opcache_max_accelerated_files"
          label={$gettext('Max Cached Files (opcache.max_accelerated_files)')}
          placeholder={$gettext('e.g. 100000')}
        />
        <ValueItem
          name="opcache_revalidate_freq"
          label={$gettext('Revalidate Frequency (opcache.revalidate_freq)')}
          placeholder={$gettext('e.g. 3 (seconds)')}
        />
        <TuneItem name="opcache_jit" label={$gettext('JIT Mode (opcache.jit)')}>
          <Select allowClear options={jitOptions()} labelRender={renderJitLabel} />
        </TuneItem>
        <ValueItem
          name="opcache_jit_buffer_size"
          label={$gettext('JIT Buffer Size (opcache.jit_buffer_size)')}
          placeholder={$gettext('e.g. 128')}
        />
      </>
    ),
  },
  {
    key: 'session',
    label: 'Session',
    keys: [
      'session_save_handler',
      'session_save_path',
      'session_gc_maxlifetime',
      'session_cookie_lifetime',
    ],
    tip: $gettext(
      'Adjust PHP session settings. When using redis or memcached, make sure the corresponding extension is installed and the service is running.',
    ),
    fields: (
      <>
        <TuneItem
          name="session_save_handler"
          label={$gettext('Save Handler (session.save_handler)')}
        >
          <Select options={toOptions(['files', 'redis', 'memcached'])} />
        </TuneItem>
        <SessionPathFields slug={slug} />
        <ValueItem
          name="session_gc_maxlifetime"
          label={$gettext('GC Max Lifetime (session.gc_maxlifetime)')}
          placeholder={$gettext('e.g. 1440 (seconds)')}
        />
        <ValueItem
          name="session_cookie_lifetime"
          label={$gettext('Cookie Lifetime (session.cookie_lifetime)')}
          placeholder={$gettext('e.g. 0 (until browser closes)')}
        />
      </>
    ),
  },
]

/** name 为请求体字段 */
function TuneItem({ name, ...props }: TuneItemProps & { name: string }) {
  return <BaseTuneItem name={name} original={useContext(ChangedContext)[name]} {...props} />
}

/** 只有 dynamic 模式使用的进程数 */
function DynamicPoolFields() {
  const pm = Form.useWatch('pm')
  if (pm !== 'dynamic') return null

  return (
    <>
      <ValueItem
        name="pm_start_servers"
        label={$gettext('Start Servers (pm.start_servers)')}
        placeholder={$gettext('e.g. 5')}
      />
      <ValueItem
        name="pm_min_spare_servers"
        label={$gettext('Min Spare Servers (pm.min_spare_servers)')}
        placeholder={$gettext('e.g. 3')}
      />
      <ValueItem
        name="pm_max_spare_servers"
        label={$gettext('Max Spare Servers (pm.max_spare_servers)')}
        placeholder={$gettext('e.g. 10')}
      />
    </>
  )
}

interface SessionPathFieldsProps {
  slug: number
}

function SessionPathFields({ slug }: SessionPathFieldsProps) {
  const handler = Form.useWatch('session_save_handler')
  const raw = Form.useWatch('session_path_raw', { preserve: true })
  const handlerChanged = 'session_save_handler' in useContext(ChangedContext)

  if (handler === 'redis' && !raw) {
    return (
      <>
        <Form.Item name={['session_redis', 'host']} label={$gettext('Redis Host')}>
          <Input placeholder="127.0.0.1" />
        </Form.Item>
        <Form.Item name={['session_redis', 'port']} label={$gettext('Redis Port')}>
          <Input placeholder="6379" />
        </Form.Item>
        <Form.Item name={['session_redis', 'password']} label={$gettext('Redis Password')}>
          <Input.Password
            autoComplete="new-password"
            placeholder={$gettext('Leave empty if no password')}
          />
        </Form.Item>
      </>
    )
  }
  if (handler === 'memcached' && !raw) {
    return (
      <>
        <Form.Item name={['session_memcached', 'host']} label={$gettext('Memcached Host')}>
          <Input placeholder="127.0.0.1" />
        </Form.Item>
        <Form.Item name={['session_memcached', 'port']} label={$gettext('Memcached Port')}>
          <Input placeholder="11211" />
        </Form.Item>
      </>
    )
  }
  return (
    <TuneItem
      name="session_save_path"
      label={$gettext('Save Path (session.save_path)')}
      // 换了处理器后原值是另一种写法
      {...(handlerChanged && { extra: null })}
    >
      <SavePathInput slug={slug} />
    </TuneItem>
  )
}

interface SavePathInputProps extends SessionPathFieldsProps {
  id?: string
  value?: string
  onChange?: (value: string) => void
}

/** 用文件保存会话时，按钮跟在输入框后 */
function SavePathInput({ slug, id, value, onChange }: SavePathInputProps) {
  const handler = Form.useWatch('session_save_handler')

  const handleClean = async () => {
    await php.cleanSession(slug)
    message.success($gettext('Cleaned successfully'))
  }

  return (
    <Flex gap="small">
      <Input
        id={id}
        placeholder={$gettext('e.g. /tmp')}
        value={value}
        onChange={(e) => onChange?.(e.target.value)}
      />
      {handler === 'files' && (
        <ConfirmDialog
          type="danger"
          content={$gettext('Are you sure you want to clean all session files?')}
          okText={$gettext('Clean')}
          onConfirm={handleClean}
        >
          <AppButton danger>{$gettext('Clean Session Files')}</AppButton>
        </ConfirmDialog>
      )}
    </Flex>
  )
}

interface ValueItemProps {
  /** numberMin 或 sizeMin 的键 */
  name: string
  label: string
  placeholder: string
  suffix?: string
}

function ValueItem({ name, label, ...props }: ValueItemProps) {
  return (
    <TuneItem name={name} label={label}>
      <TuneControl
        {...(name in sizeMin
          ? { type: 'size', min: sizeMin[name], units: ['K', 'M', 'G'] }
          : { type: 'number', min: numberMin[name] })}
        {...props}
      />
    </TuneItem>
  )
}
