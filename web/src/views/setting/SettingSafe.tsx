import { Form, Input, InputNumber, Radio, Select, Switch } from 'antd'

import ListInput from '@/components/common/ListInput'
import AppButton from '@/components/system/AppButton'
import FormSection from '@/components/system/FormSection'
import LoadError from '@/components/system/LoadError'
import { isIssued, useCerts } from '@/hooks/useCerts'
import { useResponsive } from '@/hooks/useResponsive'
import { $gettext } from '@/utils/gettext'

export default function SettingSafe(props: HttpsSectionProps) {
  return (
    <>
      <FormSection title={$gettext('Access Information')}>
        <Form.Item name="port" label={$gettext('Port')} rules={[{ required: true }]}>
          <InputNumber className="w-full" min={1} max={65535} precision={0} placeholder="8888" />
        </Form.Item>
        <Form.Item
          name="entrance"
          label={$gettext('Access Entrance')}
          extra={$gettext(
            'Set the access entrance of the panel (e.g. /mypanel) to prevent some malicious access. Leave blank to disable (not recommended)',
          )}
        >
          <Input />
        </Form.Item>
        <Form.Item
          name="entrance_error"
          label={$gettext('Entrance Error Page')}
          extra={$gettext(
            'Set the error page to display when accessing with wrong entrance. 418 shows teapot page, Nginx 404 shows nginx style 404 page, Close Connection will close the connection immediately',
          )}
        >
          <Select
            placeholder={$gettext("418 I'm a teapot")}
            options={[
              { label: $gettext("418 I'm a teapot"), value: '418' },
              { label: $gettext('Nginx 404'), value: 'nginx' },
              { label: $gettext('Close Connection'), value: 'close' },
            ]}
          />
        </Form.Item>
      </FormSection>
      <HttpsSection {...props} />
      <FormSection title={$gettext('Login')}>
        <Form.Item
          name="lifetime"
          label={$gettext('Login Timeout')}
          extra={$gettext(
            'Set the maximum lifetime (in minutes) of the login state, after which you need to log in again',
          )}
          rules={[{ required: true }]}
        >
          <InputNumber
            className="w-full"
            min={10}
            max={43200}
            placeholder="120"
            suffix={$gettext('minutes')}
          />
        </Form.Item>
        <Form.Item
          name="login_captcha"
          label={$gettext('Login Captcha')}
          extra={$gettext(
            'When enabled, a captcha will be required after 3 failed login attempts to prevent brute force attacks',
          )}
        >
          <Switch />
        </Form.Item>
      </FormSection>
      <FormSection title={$gettext('Bind')}>
        <Form.Item
          name="bind_domain"
          label={$gettext('Bind Domain')}
          extra={$gettext(
            'Restrict panel access to the specified domain names. Leave blank to allow access from any domain',
          )}
        >
          <ListInput placeholder="example.com" />
        </Form.Item>
        <Form.Item
          name="bind_ip"
          label={$gettext('Bind IP')}
          extra={$gettext(
            'Restrict panel access to the specified IP addresses. Leave blank to allow access from any IP',
          )}
        >
          <ListInput placeholder="127.0.0.1" />
        </Form.Item>
        <Form.Item
          name="bind_ua"
          label={$gettext('Bind UA')}
          className="col-span-full"
          extra={$gettext(
            'Restrict panel access to the specified User-Agent strings. Leave blank to allow access from any User-Agent',
          )}
        >
          <ListInput
            // UA 自身含空格和分号，只按换行拆分
            separator={/[\r\n]+/}
            placeholder="Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Safari/537.36"
          />
        </Form.Item>
      </FormSection>
      <FormSection title={$gettext('Reverse Proxy')}>
        <Form.Item
          name="ip_header"
          label={$gettext('Request IP Header')}
          extra={$gettext(
            'Set the header that carries the real IP of the client, useful when using CDN or reverse proxy. Leave blank to use the client IP directly',
          )}
        >
          <Input placeholder="X-Real-IP" />
        </Form.Item>
        <Form.Item
          name="trusted_proxies"
          label={$gettext('Trusted Proxies')}
          extra={$gettext(
            'The request IP header is only accepted from these proxy IPs or CIDRs, such as the IP ranges of your CDN. Loopback and private addresses are always trusted',
          )}
        >
          <ListInput placeholder="203.0.113.0/24" />
        </Form.Item>
      </FormSection>
    </>
  )
}

interface HttpsSectionProps {
  /** HTTPS 设置有未保存的修改，此时不能刷新证书 */
  certDirty: boolean
  onObtainCert: () => Promise<void>
  /** 选择已有证书后调用，此时表单不触发 onValuesChange */
  onCertPick: () => void
}

function HttpsSection({ certDirty, onObtainCert, onCertPick }: HttpsSectionProps) {
  const { isMobile } = useResponsive()
  const tls = Form.useWatch('tls')

  const options = [
    { label: $gettext('Disabled'), value: 'off' },
    { label: $gettext('ACME (Auto)'), value: 'acme' },
    { label: $gettext('Self-Signed'), value: 'self-signed' },
    { label: $gettext('Custom Certificate'), value: 'custom' },
  ]

  return (
    <FormSection
      title={$gettext('Panel HTTPS')}
      extra={
        (tls === 'acme' || tls === 'self-signed') && (
          <AppButton disabled={certDirty} onClick={onObtainCert}>
            {tls === 'acme' ? $gettext('Refresh Certificate') : $gettext('Regenerate Certificate')}
          </AppButton>
        )
      }
    >
      <Form.Item
        name="tls"
        className="col-span-full"
        extra={$gettext(
          'Enable HTTPS for the panel. ACME will automatically obtain and renew the certificate daily (requires panel accessible via public IP). Self-Signed generates a certificate automatically (browsers will show a warning). Custom allows you to provide your own certificate',
        )}
      >
        {/* 按钮组在手机上放不下 */}
        {isMobile ? (
          <Select options={options} />
        ) : (
          <Radio.Group optionType="button" options={options} />
        )}
      </Form.Item>
      {tls === 'acme' && (
        <Form.Item
          name="public_ip"
          label={$gettext('Panel Public IP')}
          className="col-span-full"
          extra={$gettext(
            'Panel public IP is used to issue HTTPS certificates using ACME. Ensure that the entered IP address is accessible from the public network.',
          )}
        >
          <ListInput placeholder="127.0.0.1" />
        </Form.Item>
      )}
      {tls === 'custom' && (
        <>
          <CertSelect onPick={onCertPick} />
          <Form.Item name="cert" label={$gettext('Certificate')} rules={[{ required: true }]}>
            <Input.TextArea className="font-mono" autoSize={{ minRows: 6, maxRows: 15 }} />
          </Form.Item>
          <Form.Item name="key" label={$gettext('Private Key')} rules={[{ required: true }]}>
            <Input.TextArea className="font-mono" autoSize={{ minRows: 6, maxRows: 15 }} />
          </Form.Item>
        </>
      )}
    </FormSection>
  )
}

function CertSelect({ onPick }: { onPick: () => void }) {
  const form = Form.useFormInstance()
  const crt = Form.useWatch('cert')
  const key = Form.useWatch('key')
  const { certs, error, refetch } = useCerts()
  const issued = certs?.filter(isIssued) ?? []

  return (
    <Form.Item label={$gettext('Use Existing Certificate')} className="col-span-full 2xl:col-auto">
      <Select
        showSearch={{ optionFilterProp: 'label' }}
        loading={!certs && !error}
        notFoundContent={error ? <LoadError error={error} onRetry={refetch} /> : undefined}
        options={issued.map(({ id, domains }) => ({ label: domains.join(', '), value: id }))}
        // 由证书内容反推选中项，手动改动后自动取消选中
        value={issued.find((item) => item.cert === crt && item.key === key)?.id}
        onChange={(id) => {
          const item = issued.find((item) => item.id === id)
          form.setFieldsValue({ cert: item.cert, key: item.key })
          onPick()
        }}
      />
    </Form.Item>
  )
}
