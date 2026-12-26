import { Form, Select, Switch } from 'antd'

import DynamicTags from '@/components/common/DynamicTags'
import PathPicker from '@/components/common/PathPicker'
import FormGrid from '@/components/system/FormGrid'
import { $gettext } from '@/utils/gettext'

import type { TabProps } from './setting'

interface Props extends TabProps {
  phpOptions: { label: string; value: number }[]
}

export default function BasicTab({ setting, patch, phpOptions }: Props) {
  return (
    <FormGrid columns={2} flush>
      <Form.Item label={$gettext('Website Directory')}>
        <PathPicker dir value={setting.path} onChange={(path) => patch({ path })} />
      </Form.Item>
      <Form.Item
        label={$gettext('Running Directory')}
        extra={$gettext('Enter running directory (needed for Laravel etc.) (absolute path)')}
      >
        <PathPicker dir value={setting.root} onChange={(root) => patch({ root })} />
      </Form.Item>
      <Form.Item className="col-span-full" label={$gettext('Default Document')}>
        <DynamicTags value={setting.index} onChange={(index) => patch({ index })} />
      </Form.Item>
      {setting.type === 'php' && (
        <>
          <Form.Item label={$gettext('PHP Version')}>
            <Select
              allowClear
              value={setting.php || null}
              options={phpOptions}
              placeholder={$gettext('Select PHP Version')}
              onChange={(php) => patch({ php: php ?? 0 })}
            />
          </Form.Item>
          <Form.Item label={$gettext('Anti-cross-site Attack')}>
            <Switch
              checked={setting.open_basedir}
              onChange={(open_basedir) => patch({ open_basedir })}
            />
          </Form.Item>
        </>
      )}
    </FormGrid>
  )
}
