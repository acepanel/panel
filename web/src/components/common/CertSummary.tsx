import {
  CheckCircleOutlined,
  ClockCircleOutlined,
  CloseCircleOutlined,
  WarningOutlined,
} from '@ant-design/icons'
import { Card, Descriptions, Flex, Progress, Tag, Typography } from 'antd'
import clsx from 'clsx'
import dayjs, { type Dayjs } from 'dayjs'

import { certStatus } from '@/utils/cert'
import { $gettext } from '@/utils/gettext'

interface Props {
  /** 服务器本地时间，格式 YYYY-MM-DD HH:mm:ss */
  notBefore: string
  notAfter: string
  issuer: string
  domains: string[]
}

const badges = {
  success: 'bg-success-subtle text-success',
  warning: 'bg-warning-subtle text-warning',
  error: 'bg-error-subtle text-error',
}

const icons = {
  success: <CheckCircleOutlined />,
  warning: <WarningOutlined />,
  error: <CloseCircleOutlined />,
}

const titles = () => ({
  success: $gettext('Certificate is valid'),
  warning: $gettext('Certificate expires soon'),
  error: $gettext('Certificate has expired'),
})

const describe = (start: Dayjs, notAfter: string) => {
  if (dayjs().isBefore(start)) {
    return {
      tone: 'warning' as const,
      icon: <ClockCircleOutlined />,
      title: $gettext('Certificate is not yet valid'),
      detail: $gettext('Valid from %{ date }', { date: start.format('YYYY-MM-DD') }),
    }
  }
  const { tone, text } = certStatus(notAfter)
  return { tone, icon: icons[tone], title: titles()[tone], detail: text }
}

export default function CertSummary({ notBefore, notAfter, issuer, domains }: Props) {
  const start = dayjs(notBefore)
  const end = dayjs(notAfter)
  const { tone, icon, title, detail } = describe(start, notAfter)

  // 已过去的有效期占比
  const total = end.diff(start)
  const elapsed = total > 0 ? Math.min(100, Math.max(0, (dayjs().diff(start) / total) * 100)) : 100

  return (
    <Card className="mb-6">
      <Flex vertical gap="medium">
        <Flex align="center" gap="medium">
          <span
            className={clsx(
              'flex size-10 shrink-0 items-center justify-center rounded-full text-xl',
              badges[tone],
            )}
          >
            {icon}
          </span>
          <div className="min-w-0">
            <div className="font-semibold">{title}</div>
            <Typography.Text type="secondary">{detail}</Typography.Text>
          </div>
        </Flex>
        <Descriptions
          size="small"
          layout="vertical"
          colon={false}
          column={{ xs: 1, md: 2 }}
          items={[
            {
              key: 'validity',
              label: $gettext('Validity Period'),
              className: 'md:w-1/2',
              children: (
                <div className="w-full max-w-60" title={`${notBefore} - ${notAfter}`}>
                  <div className="tabular-nums">
                    {start.format('YYYY-MM-DD')} → {end.format('YYYY-MM-DD')}
                  </div>
                  <Progress
                    showInfo={false}
                    size={['100%', 4]}
                    percent={elapsed}
                    strokeColor={`var(--color-${tone}-solid)`}
                  />
                </div>
              ),
            },
            { key: 'issuer', label: $gettext('Issuer'), children: issuer },
            {
              key: 'domains',
              label: `${$gettext('Domains')} ${domains.length}`,
              span: 'filled',
              children: (
                <Flex wrap gap="small">
                  {domains.map((domain) => (
                    <Tag key={domain}>{domain}</Tag>
                  ))}
                </Flex>
              ),
            },
          ]}
        />
      </Flex>
    </Card>
  )
}
