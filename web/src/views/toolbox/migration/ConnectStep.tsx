import { Form, Input, InputNumber, Radio, Select, Switch } from 'antd'

import migration, {
  type MigrationConnection,
  type MigrationPanel,
  type MigrationResource,
  type MigrationSource,
} from '@/api/panel/toolbox-migration'
import AppButton from '@/components/system/AppButton'
import FormSection from '@/components/system/FormSection'
import { useResponsive } from '@/hooks/useResponsive'
import { $gettext } from '@/utils/gettext'

import { loadItems } from './resources'

interface ConnectStepProps {
  connection: MigrationConnection
  onConnectionChange: (connection: MigrationConnection) => void
  onConnected: (source: MigrationSource, items: MigrationResource[]) => void
}

export default function ConnectStep({
  connection,
  onConnectionChange,
  onConnected,
}: ConnectStepProps) {
  const { isMobile } = useResponsive()
  const [form] = Form.useForm<MigrationConnection>()
  const isPush = connection.source_panel === 'acepanel'

  const panels: { value: MigrationPanel; label: string; description: string }[] = [
    {
      value: 'acepanel',
      label: $gettext('AcePanel → AcePanel'),
      description: $gettext('Push websites, databases, users and projects to another AcePanel.'),
    },
    {
      value: 'baota',
      label: $gettext('BaoTa → AcePanel'),
      description: $gettext('Pull websites, databases and projects from BT Panel.'),
    },
    {
      value: 'onepanel',
      label: $gettext('1Panel → AcePanel'),
      description: $gettext('Pull websites and databases from 1Panel.'),
    },
  ]
  const panelOptions = panels.map(({ value, label }) => ({ value, label }))

  const handleChange = (changed: Partial<MigrationConnection>) => {
    if (changed.source_panel) form.setFieldsValue({ url: '', token: '', api_key: '' })
    onConnectionChange(form.getFieldsValue(true))
  }

  const handleConnect = async () => {
    await form.validateFields()
    const { source } = await migration.precheck(form.getFieldsValue(true))
    onConnected(source, await loadItems())
  }

  return (
    <Form form={form} layout="vertical" initialValues={connection} onValuesChange={handleChange}>
      <FormSection
        actions={
          <AppButton type="primary" htmlType="submit" onClick={handleConnect}>
            {$gettext('Connect and read resources')}
          </AppButton>
        }
      >
        <Form.Item
          name="source_panel"
          label={$gettext('Migration source')}
          extra={panels.find(({ value }) => value === connection.source_panel)?.description}
          className="col-span-full"
        >
          {isMobile ? (
            <Select options={panelOptions} />
          ) : (
            <Radio.Group optionType="button" options={panelOptions} />
          )}
        </Form.Item>
        <Form.Item
          name="url"
          label={isPush ? $gettext('Target address') : $gettext('Source address')}
          rules={[{ required: true, message: $gettext('Please enter the panel address.') }]}
          extra={
            isPush
              ? $gettext(
                  'The target address must include the access entrance and allow this server address.',
                )
              : $gettext('The source panel API must be enabled and allow this server address.')
          }
          // 两列时独占一行，令牌的编号和内容排在一起
          className={isPush ? 'max-2xl:col-span-full' : undefined}
        >
          <Input placeholder="https://192.168.1.100:8888" />
        </Form.Item>
        {isPush ? (
          <>
            <Form.Item name="token_id" label={$gettext('Token ID')} rules={[{ required: true }]}>
              <InputNumber className="w-full" min={1} />
            </Form.Item>
            <Form.Item name="token" label={$gettext('Access token')} rules={[{ required: true }]}>
              <Input.Password
                autoComplete="new-password"
                placeholder={$gettext('Access token of the target AcePanel')}
              />
            </Form.Item>
          </>
        ) : (
          <Form.Item
            name="api_key"
            label={$gettext('API key')}
            rules={[
              { required: true, message: $gettext('Please enter the source panel API key.') },
            ]}
          >
            <Input.Password
              autoComplete="new-password"
              placeholder={$gettext('API key of the source panel')}
            />
          </Form.Item>
        )}
        <Form.Item
          name="skip_verify"
          label={$gettext('Ignore Certificate')}
          extra={$gettext(
            'Turn on for self-signed certificates. The server identity is no longer verified.',
          )}
        >
          <Switch />
        </Form.Item>
      </FormSection>
    </Form>
  )
}
