import { Form, Input, Switch } from 'antd'

import DynamicInput from '@/components/common/DynamicInput'
import FormGrid from '@/components/system/FormGrid'
import { $gettext } from '@/utils/gettext'

export default function StartupFields() {
  return (
    <>
      <Form.Item
        name="command"
        label={$gettext('Command')}
        extra={$gettext('Override the default CMD of the image')}
      >
        <DynamicInput placeholder={$gettext('Command argument')} />
      </Form.Item>
      <Form.Item
        name="entrypoint"
        label={$gettext('Entrypoint')}
        extra={$gettext('Override the default ENTRYPOINT of the image')}
      >
        <DynamicInput placeholder={$gettext('Entrypoint argument')} />
      </Form.Item>
      <FormGrid columns={2}>
        <Form.Item
          name="working_dir"
          label={$gettext('Working Directory')}
          extra={$gettext('Optional, uses the image default if empty')}
        >
          <Input />
        </Form.Item>
        <Form.Item
          name="user"
          label={$gettext('User')}
          extra={$gettext('Optional, uses the image default if empty')}
        >
          <Input />
        </Form.Item>
      </FormGrid>
      <FormGrid columns={4} className="max-md:grid-cols-2">
        <Form.Item name="tty" label={$gettext('TTY (-t)')}>
          <Switch />
        </Form.Item>
        <Form.Item name="open_stdin" label={$gettext('STDIN (-i)')}>
          <Switch />
        </Form.Item>
        <Form.Item name="init" label={$gettext('Init Process')}>
          <Switch />
        </Form.Item>
      </FormGrid>
    </>
  )
}
