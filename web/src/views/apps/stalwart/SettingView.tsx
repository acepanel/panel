import { useQuery } from '@tanstack/react-query'
import { Flex, Form, Input, InputNumber, Switch, Typography } from 'antd'
import { useState } from 'react'

import stalwart from '@/api/apps/stalwart'
import AppButton from '@/components/system/AppButton'
import FormSection from '@/components/system/FormSection'
import GroupForm from '@/components/system/GroupForm'
import LoadState from '@/components/system/LoadState'
import SaveField from '@/components/system/SaveField'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import CertSelect from './CertSelect'

interface Listeners {
  submission: boolean
  imap: boolean
  pop3: boolean
}

interface Relay {
  enabled: boolean
  host: string
  port: number | null
  username: string
  password: string
  implicit_tls: boolean
}

const settingsKey = ['stalwart', 'settings']

const handleSaved = () => {
  // 运行状态中也有主机名，一并重取
  void queryClient.invalidateQueries({ queryKey: ['stalwart'] })
  message.success($gettext('Saved successfully'))
}

export default function SettingView() {
  const { data, error, refetch } = useQuery({
    queryKey: settingsKey,
    queryFn: () => muteAlert(() => stalwart.settings()),
  })

  return (
    <Flex vertical gap="medium">
      <FormSection title={$gettext('Basic Settings')}>
        {data ? (
          <BasicFields saved={data} />
        ) : (
          <div className="col-span-full mb-6">
            <LoadState error={error} onRetry={refetch} />
          </div>
        )}
        {/* 账号存在面板里，邮件服务停止时也能查看 */}
        <AdminCredentials />
      </FormSection>
      {data && (
        <>
          <ListenersForm saved={data.listeners} />
          <RelayForm saved={{ ...data.relay, password: '' }} />
        </>
      )}
    </Flex>
  )
}

function BasicFields({ saved }: { saved: { hostname: string; cert_id: number } }) {
  const saveHostname = async (hostname: string) => {
    await stalwart.saveHostname(hostname)
    handleSaved()
  }

  const saveCert = async (certId: number) => {
    await stalwart.saveCert(certId)
    handleSaved()
  }

  return (
    <>
      <SaveField
        label={$gettext('Hostname')}
        extra={$gettext(
          'Public hostname of this mail server, used in the SMTP greeting, MX records and client autoconfig. It must resolve to this server and its reverse DNS must point back to it.',
        )}
        rules={[{ required: true }]}
        saved={saved.hostname}
        onSave={saveHostname}
      >
        <Input placeholder="mail.example.com" />
      </SaveField>
      <SaveField
        label={$gettext('TLS Certificate')}
        extra={$gettext(
          'Choose a certificate from Certificate management that covers the hostname. It is used for SMTP, IMAP and POP3 connections, and the panel pushes renewed certificates automatically.',
        )}
        saved={saved.cert_id}
        onSave={saveCert}
      >
        <CertSelect emptyText={$gettext('Not bound (self-signed certificate)')} />
      </SaveField>
    </>
  )
}

function AdminCredentials() {
  const [admin, setAdmin] = useState<{ username: string; password: string }>()

  const handleView = async () => {
    setAdmin(await stalwart.admin())
  }

  return (
    <Form.Item
      layout="vertical"
      label={$gettext('Administrator Credentials')}
      extra={$gettext(
        'The panel manages the server with this account. You can also use it to sign in to the built-in Stalwart WebUI at /admin once a reverse proxy website for the hostname exists.',
      )}
    >
      {admin ? (
        <Flex wrap align="center" className="gap-x-6">
          <Credential label={$gettext('Username')} value={admin.username} />
          <Credential label={$gettext('Password')} value={admin.password} />
        </Flex>
      ) : (
        <AppButton onClick={handleView}>{$gettext('View')}</AppButton>
      )}
    </Form.Item>
  )
}

function Credential({ label, value }: { label: string; value: string }) {
  return (
    <Flex gap="small">
      <Typography.Text type="secondary">{label}</Typography.Text>
      <Typography.Text copyable className="break-all">
        {value}
      </Typography.Text>
    </Flex>
  )
}

function ListenersForm({ saved }: { saved: Listeners }) {
  const handleSave = async (values: Listeners) => {
    await stalwart.saveListeners(values)
    // 服务重启期间读不到设置
    queryClient.setQueryData(settingsKey, (old: any) => ({ ...old, listeners: values }))
    handleSaved()
  }

  return (
    <GroupForm
      saved={saved}
      title={$gettext('Listening Ports')}
      description={$gettext(
        'Ports 25 (SMTP), 465 (SMTPS), 993 (IMAPS), 995 (POP3S) and 4190 (ManageSieve) are always on. The STARTTLS ports below are optional and saving restarts the service.',
      )}
      restart
      onSave={handleSave}
    >
      <Form.Item
        name="submission"
        label={$gettext('587 Submission')}
        extra={$gettext('STARTTLS submission, used by most mail clients')}
      >
        <Switch />
      </Form.Item>
      <Form.Item
        name="imap"
        label={$gettext('143 IMAP')}
        extra={$gettext('STARTTLS IMAP, 993 is preferred')}
      >
        <Switch />
      </Form.Item>
      <Form.Item
        name="pop3"
        label={$gettext('110 POP3')}
        extra={$gettext('STARTTLS POP3, 995 is preferred')}
      >
        <Switch />
      </Form.Item>
    </GroupForm>
  )
}

function RelayForm({ saved }: { saved: Relay }) {
  const [form] = Form.useForm<Relay>()

  const handleSave = async (values: Relay) => {
    await stalwart.saveRelay(values)
    form.setFieldValue('password', '')
    handleSaved()
  }

  return (
    <GroupForm
      form={form}
      saved={saved}
      title={$gettext('Outbound Relay')}
      description={$gettext(
        'Most cloud providers block outbound port 25. When enabled, all outgoing mail to other domains is handed to the relay (smarthost) over port 587 (STARTTLS) or 465 (implicit TLS) instead of being delivered directly.',
      )}
      onSave={handleSave}
    >
      <Form.Item name="enabled" label={$gettext('Enable')}>
        <Switch />
      </Form.Item>
      <RelayFields />
    </GroupForm>
  )
}

function RelayFields() {
  const enabled = Form.useWatch('enabled')
  if (!enabled) return null

  return (
    <>
      <Form.Item name="host" label={$gettext('Relay Host')} rules={[{ required: true }]}>
        <Input placeholder="smtp.example.com" />
      </Form.Item>
      <Form.Item name="port" label={$gettext('Port')} rules={[{ required: true }]}>
        <InputNumber className="w-full" min={1} max={65535} />
      </Form.Item>
      <Form.Item name="username" label={$gettext('Username')}>
        <Input />
      </Form.Item>
      <Form.Item
        name="password"
        label={$gettext('Password')}
        extra={$gettext('Leave empty to keep the current password')}
      >
        <Input.Password autoComplete="new-password" />
      </Form.Item>
      <Form.Item
        name="implicit_tls"
        label={$gettext('Implicit TLS')}
        extra={$gettext('Turn on for port 465, off for 587 STARTTLS')}
      >
        <Switch />
      </Form.Item>
    </>
  )
}
