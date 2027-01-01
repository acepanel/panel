import { Form, Input, Radio, Select, Switch } from 'antd'

import PathPicker from '@/components/common/PathPicker'
import FormSection from '@/components/system/FormSection'
import { translateTitle } from '@/locales/menu'
import { menus } from '@/router/routes'
import { $gettext, locales } from '@/utils/gettext'
import { toOptions } from '@/utils/options'

// 不允许隐藏的菜单
const forbiddenHiddenMenus = ['home', 'setting']

export default function SettingBase() {
  return (
    <>
      <FormSection title={$gettext('Panel')}>
        <Form.Item name="name" label={$gettext('Panel Name')} rules={[{ required: true }]}>
          <Input placeholder={$gettext('Panel Name')} />
        </Form.Item>
        <Form.Item name="locale" label={$gettext('Language')}>
          <Select options={Object.entries(locales).map(([value, label]) => ({ label, value }))} />
        </Form.Item>
        <Form.Item name="custom_logo" label={$gettext('Custom Logo')}>
          <Input placeholder={$gettext('Please enter the complete URL')} />
        </Form.Item>
        <Form.Item name="hidden_menu" label={$gettext('Hide Menu')}>
          <Select
            mode="multiple"
            allowClear
            showSearch={{ optionFilterProp: 'label' }}
            options={menus.map(({ name, title }) => ({
              label: translateTitle(title),
              value: name,
              disabled: forbiddenHiddenMenus.includes(name),
            }))}
          />
        </Form.Item>
      </FormSection>
      <FormSection title={$gettext('Path')}>
        <Form.Item
          name="website_path"
          label={$gettext('Default Website Directory')}
          rules={[{ required: true }]}
        >
          <PathPicker dir fallback="/opt/ace/sites" placeholder="/opt/ace/sites" />
        </Form.Item>
        <Form.Item
          name="project_path"
          label={$gettext('Default Project Directory')}
          rules={[{ required: true }]}
        >
          <PathPicker dir fallback="/opt/ace/projects" placeholder="/opt/ace/projects" />
        </Form.Item>
        <Form.Item
          name="backup_path"
          label={$gettext('Default Backup Directory')}
          rules={[{ required: true }]}
        >
          <PathPicker dir fallback="/opt/ace/backup" placeholder="/opt/ace/backup" />
        </Form.Item>
        <Form.Item name="backup_format" label={$gettext('Backup Compression Format')}>
          <Select options={toOptions(['tar.xz', 'tar.gz', 'tar.zst', 'zip', '7z'])} />
        </Form.Item>
        <Form.Item name="backup_cpu_limit" label={$gettext('Backup CPU Limit')}>
          <Select
            options={[
              { label: $gettext('Unlimited'), value: 100 },
              ...[80, 60, 40, 20].map((value) => ({ label: `${value}%`, value })),
            ]}
          />
        </Form.Item>
        <Form.Item name="container_sock" label={$gettext('Container Socket')}>
          <Input placeholder="/var/run/docker.sock" />
        </Form.Item>
      </FormSection>
      <FormSection title={$gettext('Update')}>
        <Form.Item
          name="channel"
          label={$gettext('Update Channel')}
          className="col-span-full 2xl:col-auto"
        >
          <Radio.Group
            optionType="button"
            options={[
              { label: $gettext('Stable'), value: 'stable' },
              { label: $gettext('Beta'), value: 'beta' },
            ]}
          />
        </Form.Item>
        <Form.Item
          name="auto_update"
          label={$gettext('Auto Update')}
          extra={$gettext(
            'When enabled, the panel will automatically check for and install updates when they are available. It is recommended to keep this enabled to ensure you have the latest features and security patches',
          )}
        >
          <Switch />
        </Form.Item>
        <Form.Item
          name="offline_mode"
          label={$gettext('Offline Mode')}
          extra={$gettext(
            'When enabled, the panel will not attempt to connect to external services for updates or other features. This may limit some functionalities',
          )}
        >
          <Switch />
        </Form.Item>
      </FormSection>
      <FormSection title={$gettext('Other')}>
        <Form.Item name="ipdb_type" label={$gettext('IP Database')}>
          <Radio.Group
            optionType="button"
            options={[
              { label: $gettext('Disabled'), value: '' },
              { label: $gettext('Subscribe'), value: 'subscribe' },
              { label: $gettext('Custom File'), value: 'custom' },
            ]}
          />
        </Form.Item>
        <IPDBFields />
      </FormSection>
    </>
  )
}

function IPDBFields() {
  const type = Form.useWatch('ipdb_type')

  if (type === 'subscribe') {
    return (
      <Form.Item
        name="ipdb_url"
        label={$gettext('Subscribe URL')}
        className="2xl:col-span-2"
        extra={$gettext('Auto-update weekly, compatible with IPIP.NET format (.ipdb)')}
      >
        <Input placeholder="https://fastly.jsdelivr.net/npm/qqwry.ipdb/qqwry.ipdb" />
      </Form.Item>
    )
  }
  if (type === 'custom') {
    return (
      <Form.Item
        name="ipdb_path"
        label={$gettext('IPDB Path')}
        className="2xl:col-span-2"
        extra={$gettext('Compatible with IPIP.NET format (.ipdb)')}
      >
        <PathPicker
          dir={false}
          fallback="/opt/ace"
          placeholder={$gettext('GeoIP database file path (.ipdb)')}
        />
      </Form.Item>
    )
  }
  return null
}
