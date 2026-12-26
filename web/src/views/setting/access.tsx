import { Alert, Flex, Typography } from 'antd'

import { confirmAction } from '@/utils/confirm'
import { $gettext } from '@/utils/gettext'

import { inRange } from './ipRange'

const isCurrentHost = (domain: string) => {
  const { hostname } = window.location
  return domain === hostname || URL.parse(`http://${domain}`)?.hostname === hostname
}

/** 保存后的访问地址，绑定了多个域名时逐个列出，正在使用的在最前 */
export function accessUrls(next: any, saved: any): string[] {
  const { protocol, hostname, port } = window.location
  // 端口和协议没改时沿用当前地址，反向代理的端口与面板不同
  const kept = next.port === saved.port && (next.tls === 'off') === (saved.tls === 'off')
  const scheme = kept ? protocol : next.tls === 'off' ? 'http:' : 'https:'
  const suffix = kept ? port && `:${port}` : `:${next.port}`
  const domains: string[] = next.bind_domain
  const hosts =
    domains.length > 0 ? new Set([...domains.filter(isCurrentHost), ...domains]) : [hostname]
  return [...hosts].map((host) => `${scheme}//${host}${suffix}${next.entrance}`)
}

interface Blocked {
  label: string
  value: string
}

/** 当前的域名、IP、UA 中不在绑定范围内的 */
function findBlocked(next: any, ip: string) {
  const blocked: Blocked[] = []

  if (next.bind_domain.length > 0 && !next.bind_domain.some(isCurrentHost)) {
    blocked.push({ label: $gettext('Domain'), value: window.location.hostname })
  }
  if (next.bind_ip.length > 0 && !next.bind_ip.some((range: string) => inRange(ip, range))) {
    blocked.push({ label: 'IP', value: ip })
  }
  if (next.bind_ua.length > 0 && !next.bind_ua.includes(navigator.userAgent)) {
    blocked.push({ label: 'UA', value: navigator.userAgent })
  }
  return blocked
}

/** 会改变访问方式的保存，先列出新地址和会被挡住的情况 */
export async function confirmAccess(next: any, saved: any, onConfirm: () => Promise<unknown>) {
  const blocked = findBlocked(next, saved.client_ip)

  return await confirmAction({
    title: $gettext('Save and Restart'),
    okText: $gettext('Save and Restart'),
    content: (
      <Flex vertical gap="medium">
        <Flex vertical>
          <Typography.Text type="secondary">{$gettext('Access URL')}</Typography.Text>
          {accessUrls(next, saved).map((url) => (
            <Typography.Text key={url} copyable className="break-all">
              {url}
            </Typography.Text>
          ))}
        </Flex>
        {blocked.length > 0 && (
          <Alert
            showIcon
            type="warning"
            className="items-start"
            classNames={{ icon: 'mt-1' }}
            title={
              <>
                {$gettext(
                  'Access from the following is not in the bound list and will be blocked after saving:',
                )}
                {blocked.map(({ label, value }) => (
                  <div key={label} className="wrap-anywhere">
                    {label}: {value}
                  </div>
                ))}
              </>
            }
          />
        )}
      </Flex>
    ),
    onConfirm,
  })
}
