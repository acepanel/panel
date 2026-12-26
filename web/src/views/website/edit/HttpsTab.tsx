import { SafetyCertificateOutlined } from '@ant-design/icons'
import { Card, Collapse, Flex, Form, Input, Select, Switch, Typography } from 'antd'

import CertSummary from '@/components/common/CertSummary'
import FormGrid from '@/components/system/FormGrid'
import LoadError from '@/components/system/LoadError'
import { isIssued, useCerts } from '@/hooks/useCerts'
import { certStatus } from '@/utils/cert'
import { formatDateTime } from '@/utils/common'
import { $gettext } from '@/utils/gettext'

import { tlsVersionOptions } from '../tlsVersions'
import IssueButton from './IssueButton'
import { toggleArg, type TabProps } from './setting'

interface Props extends TabProps {
  /** 上次读取的证书，配置里的有效期等信息只属于它 */
  savedCert: string
  onIssue: (dnsId?: number) => Promise<unknown>
}

export default function HttpsTab({ setting, patch, features, savedCert, onIssue }: Props) {
  const { certs, error, refetch } = useCerts()
  const content = setting.ssl_cert.trim()
  const current = content && certs?.find((item) => item.cert.trim() === content)

  const handleSelect = (id: number) => {
    const selected = certs!.find((item) => item.id === id)
    patch({ ssl: true, ssl_cert: selected.cert, ssl_key: selected.key })
  }

  return (
    <>
      <Summary setting={setting} savedCert={savedCert} current={current} />
      <FormGrid columns={2}>
        <Form.Item label={$gettext('Use Existing Certificate')}>
          <Flex wrap gap="small" className="md:flex-nowrap">
            {error ? (
              <div className="min-w-0 flex-1 max-md:basis-full">
                <LoadError error={error} onRetry={refetch} />
              </div>
            ) : (
              <Select
                className="min-w-0 flex-1 max-md:basis-full"
                showSearch={{ optionFilterProp: 'label' }}
                value={current?.id ?? null}
                loading={!certs}
                options={certs?.map((item) => ({
                  label: item.domains?.join(', ') || $gettext('None'),
                  value: item.id,
                  disabled: !isIssued(item),
                  status: item.cert ? certStatus(item.not_after).text : $gettext('Not issued'),
                }))}
                optionRender={({ data: option }) => (
                  <Flex vertical>
                    <span className="truncate">{option.label}</span>
                    <Typography.Text type="secondary" className="text-xs">
                      {option.status}
                    </Typography.Text>
                  </Flex>
                )}
                onChange={handleSelect}
              />
            )}
            {setting.domains.length > 0 && (
              <IssueButton domains={setting.domains} onIssue={onIssue} />
            )}
          </Flex>
        </Form.Item>
        {setting.ssl && (
          <Form.Item label={$gettext('TLS Version')}>
            <Select
              mode="multiple"
              showSearch={{ optionFilterProp: 'label' }}
              value={setting.ssl_protocols}
              options={tlsVersionOptions(features.tlsVersions)}
              onChange={(ssl_protocols) => patch({ ssl_protocols })}
            />
          </Form.Item>
        )}
      </FormGrid>
      <Switches setting={setting} patch={patch} features={features} />
      {setting.ssl && (
        <Collapse
          defaultActiveKey={setting.ssl_cert ? [] : ['pem']}
          items={[
            {
              key: 'pem',
              label: `${$gettext('Certificate')} / ${$gettext('Private Key')}`,
              children: (
                <FormGrid columns={2} flush>
                  <Form.Item label={$gettext('Certificate')}>
                    <Input.TextArea
                      rows={10}
                      value={setting.ssl_cert}
                      placeholder={$gettext('Enter the content of the PEM certificate file')}
                      onChange={(e) => patch({ ssl_cert: e.target.value })}
                    />
                  </Form.Item>
                  <Form.Item label={$gettext('Private Key')}>
                    <Input.TextArea
                      rows={10}
                      value={setting.ssl_key}
                      placeholder={$gettext('Enter the content of the KEY private key file')}
                      onChange={(e) => patch({ ssl_key: e.target.value })}
                    />
                  </Form.Item>
                </FormGrid>
              ),
            },
          ]}
        />
      )}
    </>
  )
}

interface SummaryProps extends Pick<Props, 'setting' | 'savedCert'> {
  /** 证书管理里内容相同的证书 */
  current?: any
}

function Summary({ setting, savedCert, current }: SummaryProps) {
  if (setting.ssl_cert && setting.ssl_cert === savedCert && setting.ssl_issuer) {
    return (
      <CertSummary
        notBefore={setting.ssl_not_before}
        notAfter={setting.ssl_not_after}
        issuer={setting.ssl_issuer}
        domains={setting.ssl_dns_names ?? []}
      />
    )
  }
  if (current) {
    return (
      <CertSummary
        notBefore={formatDateTime(current.not_before)}
        notAfter={formatDateTime(current.not_after)}
        issuer={current.issuer}
        domains={current.dns_names ?? []}
      />
    )
  }
  return (
    <Card className="mb-6" classNames={{ body: 'flex items-center gap-4' }}>
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-bg-subtle text-xl text-text-tertiary">
        <SafetyCertificateOutlined />
      </span>
      <Flex vertical>
        <span className="font-semibold">{$gettext('Certificate')}</span>
        <Typography.Text type="secondary">
          {setting.ssl_cert ? $gettext('Custom Certificate') : $gettext('Not configured')}
        </Typography.Text>
      </Flex>
    </Card>
  )
}

function Switches({ setting, patch, features }: TabProps) {
  const { listens } = setting

  const toggleQuic = (checked: boolean) =>
    patch({
      listens: listens.map((listen) =>
        listen.args.includes('ssl') && listen.args.includes('quic') !== checked
          ? toggleArg(listen, 'quic', checked)
          : listen,
      ),
    })

  return (
    <div className="grid grid-cols-2 md:flex md:gap-x-10">
      <Form.Item label="HTTPS">
        <Switch checked={setting.ssl} onChange={(ssl) => patch({ ssl })} />
      </Form.Item>
      {setting.ssl && (
        <>
          <Form.Item label={$gettext('HTTP Redirect')}>
            <Switch
              checked={setting.http_redirect}
              onChange={(http_redirect) => patch({ http_redirect })}
            />
          </Form.Item>
          <Form.Item label="HSTS">
            <Switch checked={setting.hsts} onChange={(hsts) => patch({ hsts })} />
          </Form.Item>
          {features.ocsp && (
            <Form.Item label={$gettext('OCSP Stapling')}>
              <Switch checked={setting.ocsp} onChange={(ocsp) => patch({ ocsp })} />
            </Form.Item>
          )}
          {/* 首次开启 HTTPS 时后端总会启用，保存后才能改 */}
          {features.quic && listens.some(({ args }) => args.includes('ssl')) && (
            <Form.Item label="HTTP/3">
              <Switch
                checked={listens.some(({ args }) => args.includes('quic'))}
                onChange={toggleQuic}
              />
            </Form.Item>
          )}
        </>
      )}
    </div>
  )
}
