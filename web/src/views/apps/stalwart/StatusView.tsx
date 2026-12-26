import { useQuery } from '@tanstack/react-query'
import { Alert, Badge, Button, Card, Flex, Form, Input, Tag, Typography } from 'antd'
import { useState } from 'react'

import stalwart from '@/api/apps/stalwart'
import TagList from '@/components/common/TagList'
import AppButton from '@/components/system/AppButton'
import FormGrid from '@/components/system/FormGrid'
import GroupForm from '@/components/system/GroupForm'
import InfoList from '@/components/system/InfoList'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { openPage } from '@/utils/navigation'
import { queryClient } from '@/utils/query'

import CertSelect from './CertSelect'

interface Status {
  initialized: boolean
  hostname: string
  domain_count: number
  http_port: number
  proxy_website_id: number
  proxy_website_name: string
  proxy_domains: string[] | null
  proxy_missing_domains: string[] | null
}

const refreshStatus = () => {
  void queryClient.invalidateQueries({ queryKey: ['stalwart', 'load'] })
}

export default function StatusView({ status }: { status: Status }) {
  if (!status.initialized) return <InitForm />

  return (
    <Flex vertical gap="medium">
      <OverviewCard status={status} />
      <CheckCard />
      {/* 服务停止或刚启动时取不到 */}
      {status.proxy_domains && <ProxyCard status={status} />}
    </Flex>
  )
}

interface InitValues {
  hostname: string
  domain: string
}

function InitForm() {
  const [form] = Form.useForm<InitValues>()

  // 主机名通常是 mail 加域名，改过后不覆盖
  const handleChange = ({ domain }: { domain?: string }) => {
    if (domain === undefined || form.isFieldTouched('hostname')) return
    form.setFields([{ name: 'hostname', value: domain && `mail.${domain}`, touched: false }])
  }

  const handleInit = async ({ hostname, domain }: InitValues) => {
    try {
      await stalwart.init(hostname, domain)
      message.success($gettext('Initialized successfully'))
    } finally {
      // 反代超时断开时服务端仍可能已完成初始化
      refreshStatus()
    }
  }

  return (
    <GroupForm
      form={form}
      saved={{ hostname: '', domain: '' }}
      title={$gettext('Initialize')}
      description={$gettext(
        'The mail server is installed but not initialized. Enter the public hostname of this server and the first email domain to serve. Initialization takes about a minute and restarts the service several times.',
      )}
      okText={$gettext('Initialize')}
      onValuesChange={handleChange}
      onSave={handleInit}
    >
      <Form.Item name="domain" label={$gettext('Email Domain')} rules={[{ required: true }]}>
        <Input placeholder="example.com" />
      </Form.Item>
      <Form.Item name="hostname" label={$gettext('Hostname')} rules={[{ required: true }]}>
        <Input placeholder="mail.example.com" />
      </Form.Item>
    </GroupForm>
  )
}

function OverviewCard({ status }: { status: Status }) {
  return (
    <Card title={$gettext('Overview')}>
      <InfoList
        items={[
          [
            $gettext('Hostname'),
            status.hostname ? (
              <Typography.Text key="hostname" copyable>
                {status.hostname}
              </Typography.Text>
            ) : (
              '-'
            ),
          ],
          [$gettext('Domains'), status.proxy_domains ? status.domain_count : '-'],
          [
            $gettext('HTTP Port'),
            <Typography.Text key="port" copyable>
              {`127.0.0.1:${status.http_port}`}
            </Typography.Text>,
          ],
        ]}
      />
    </Card>
  )
}

const checkStatus = (status: string) => {
  switch (status) {
    case 'ok':
      return { color: 'green', text: $gettext('Passed') }
    case 'warn':
      return { color: 'orange', text: $gettext('Warning') }
    case 'fail':
      return { color: 'red', text: $gettext('Failed') }
    default:
      return { text: $gettext('Skipped') }
  }
}

function CheckCard() {
  // 结果保留在缓存里，切换标签后仍在
  const { data, isFetching, refetch } = useQuery<any[]>({
    queryKey: ['stalwart', 'check'],
    queryFn: () => stalwart.check(),
    enabled: false,
  })

  return (
    <Card
      title={$gettext('Self Check')}
      extra={
        <AppButton loading={isFetching} onClick={() => refetch()}>
          {$gettext('Run Check')}
        </AppButton>
      }
    >
      <Flex vertical gap="medium">
        <Typography.Text type="secondary">
          {$gettext(
            'Checks outbound port 25, hostname resolution, reverse DNS, IP blacklists, listening ports and conflicting services. Fix failed items before sending mail.',
          )}
        </Typography.Text>
        {data && (
          <InfoList
            column={{ xs: 1, xl: 2 }}
            items={data.map(({ key, status, title, detail }) => {
              const { color, text } = checkStatus(status)
              return [
                title,
                <Flex key={key} align="baseline" gap="small">
                  <Tag color={color}>{text}</Tag>
                  <span className="min-w-0">{detail}</span>
                </Flex>,
              ]
            })}
          />
        )}
      </Flex>
    </Card>
  )
}

function ProxyCard({ status }: { status: Status }) {
  const missing = status.proxy_missing_domains ?? []

  const handleProxy = async (certId: number) => {
    const { warnings } = await stalwart.proxy(certId)
    warnings?.forEach((item: string) => message.warning(item))
    message.success($gettext('Reverse proxy website is ready'))
    refreshStatus()
  }

  return (
    <Card title={$gettext('Reverse Proxy')}>
      <Flex vertical gap="medium">
        <Typography.Text type="secondary">
          {$gettext(
            'The Stalwart admin UI, client autoconfig and MTA-STS policy are served over plain HTTP on 127.0.0.1:%{ port } and are not exposed directly. The panel can create one reverse proxy website covering all hostnames below and point it to http://127.0.0.1:%{ port }. Mail protocols (25, 465, 587, 993) are served by Stalwart directly and do not go through it.',
            { port: String(status.http_port) },
          )}
        </Typography.Text>
        <TagList items={status.proxy_domains} />
        {status.proxy_website_id ? (
          <>
            {missing.length > 0 ? (
              <Alert
                showIcon
                type="warning"
                title={$gettext(
                  'Website %{ name } exists but is missing hostnames for newly added domains: %{ domains }',
                  { name: status.proxy_website_name, domains: missing.join(', ') },
                )}
              />
            ) : (
              <Badge
                status="success"
                text={$gettext('Website %{ name } covers all hostnames above', {
                  name: status.proxy_website_name,
                })}
              />
            )}
            <Flex wrap gap="small">
              {missing.length > 0 && (
                <AppButton type="primary" onClick={() => handleProxy(0)}>
                  {$gettext('Sync Hostnames')}
                </AppButton>
              )}
              <Button onClick={() => openPage('/website')}>
                {$gettext('Open Website Management')}
              </Button>
            </Flex>
          </>
        ) : (
          <ProxyForm onCreate={handleProxy} />
        )}
      </Flex>
    </Card>
  )
}

function ProxyForm({ onCreate }: { onCreate: (certId: number) => Promise<void> }) {
  const [certId, setCertId] = useState(0)

  return (
    <div>
      <FormGrid>
        <Form.Item
          layout="vertical"
          label={$gettext('Certificate')}
          extra={
            <>
              <div>{$gettext('Select a certificate covering the hostnames above')}</div>
              <div>
                {$gettext(
                  'The certificate is deployed to the website with HTTPS enabled and, if the mail server has no certificate yet, also bound to it for SMTP and IMAP.',
                )}
              </div>
            </>
          }
        >
          <CertSelect
            emptyText={$gettext('Do not bind a certificate for now')}
            value={certId}
            onChange={setCertId}
          />
        </Form.Item>
      </FormGrid>
      <AppButton type="primary" onClick={() => onCreate(certId)}>
        {$gettext('Create Reverse Proxy Website')}
      </AppButton>
    </div>
  )
}
