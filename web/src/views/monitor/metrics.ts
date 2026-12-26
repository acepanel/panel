import { $gettext } from '@/utils/gettext'

interface Metric {
  value: string
  label: string
  unit?: string
  /** 能否限定对象，不写表示不能 */
  target?: 'optional' | 'required'
  placeholder?: string
}

// 只判断是否在运行，不需要运算符与阈值
const statusMetrics = ['service', 'project', 'container', 'app', 'database']

export const isStatusMetric = (type: string) => statusMetrics.includes(type)

/** 按类别分组的告警指标 */
const metricGroups = (): { label: string; metrics: Metric[] }[] => [
  {
    label: $gettext('System'),
    metrics: [
      { value: 'cpu', label: $gettext('CPU Usage'), unit: '%' },
      { value: 'memory', label: $gettext('Memory Usage'), unit: '%' },
      { value: 'swap', label: $gettext('Swap Usage'), unit: '%' },
      { value: 'load1', label: $gettext('1 Minute Load') },
      { value: 'load5', label: $gettext('5 Minutes Load') },
      { value: 'load15', label: $gettext('15 Minutes Load') },
    ],
  },
  {
    label: $gettext('Disk'),
    metrics: [
      {
        value: 'disk',
        label: $gettext('Disk Usage'),
        unit: '%',
        target: 'optional',
        placeholder: $gettext('Mount point, e.g. /, empty for all'),
      },
      {
        value: 'disk_inode',
        label: $gettext('Disk Inode Usage'),
        unit: '%',
        target: 'optional',
        placeholder: $gettext('Mount point, e.g. /, empty for all'),
      },
      {
        value: 'disk_read',
        label: $gettext('Disk Read Speed'),
        unit: 'MB/s',
        target: 'optional',
        placeholder: $gettext('Device name, e.g. sda, empty for all'),
      },
      {
        value: 'disk_write',
        label: $gettext('Disk Write Speed'),
        unit: 'MB/s',
        target: 'optional',
        placeholder: $gettext('Device name, e.g. sda, empty for all'),
      },
    ],
  },
  {
    label: $gettext('Network'),
    metrics: [
      {
        value: 'net_in',
        label: $gettext('Network Download Speed'),
        unit: 'MB/s',
        target: 'optional',
        placeholder: $gettext('Interface name, e.g. eth0, empty for all'),
      },
      {
        value: 'net_out',
        label: $gettext('Network Upload Speed'),
        unit: 'MB/s',
        target: 'optional',
        placeholder: $gettext('Interface name, e.g. eth0, empty for all'),
      },
    ],
  },
  {
    label: $gettext('Website'),
    metrics: [
      {
        value: 'website_5xx',
        label: $gettext('Website 5xx Responses (this hour)'),
        unit: $gettext('times'),
        target: 'optional',
        placeholder: $gettext('Website name, empty for all'),
      },
      {
        value: 'website_error',
        label: $gettext('Website Error Rate (this hour)'),
        unit: '%',
        target: 'optional',
        placeholder: $gettext('Website name, empty for all'),
      },
      {
        value: 'website_expire',
        label: $gettext('Website Remaining Days'),
        unit: $gettext('days'),
        target: 'optional',
        placeholder: $gettext('Website name, empty for all'),
      },
    ],
  },
  {
    label: $gettext('Certificate'),
    metrics: [
      {
        value: 'cert_expire',
        label: $gettext('Certificate Remaining Days'),
        unit: $gettext('days'),
        target: 'optional',
        placeholder: $gettext('Any domain of the certificate, empty for all'),
      },
    ],
  },
  {
    label: $gettext('Running Status'),
    metrics: [
      {
        value: 'service',
        label: $gettext('Service Not Running'),
        target: 'required',
        placeholder: $gettext('Service name, e.g. nginx'),
      },
      {
        value: 'project',
        label: $gettext('Project Not Running'),
        target: 'optional',
        placeholder: $gettext('Project name, empty for all'),
      },
      {
        value: 'container',
        label: $gettext('Container Not Running'),
        target: 'optional',
        placeholder: $gettext('Container name, empty for all'),
      },
      {
        value: 'app',
        label: $gettext('App Not Running'),
        target: 'optional',
        placeholder: $gettext('App slug, e.g. nginx, empty for all'),
      },
      {
        value: 'database',
        label: $gettext('Database Server Unreachable'),
        target: 'optional',
        placeholder: $gettext('Database server name, empty for all'),
      },
    ],
  },
]

export const metricOptions = () =>
  metricGroups().map(({ label, metrics }) => ({
    label,
    options: metrics.map((metric) => ({ label: metric.label, value: metric.value })),
  }))

export const alertOperators = () => [
  { label: $gettext('greater than'), value: 'gt' },
  { label: $gettext('greater than or equal to'), value: 'gte' },
  { label: $gettext('less than'), value: 'lt' },
  { label: $gettext('less than or equal to'), value: 'lte' },
]

export const metricOf = (type: string): Metric =>
  metricGroups()
    .flatMap(({ metrics }) => metrics)
    .find(({ value }) => value === type) ?? { value: type, label: type }

/** 指标名，限定了目标时附上目标 */
export const metricText = ({ type, target }: any) => {
  const { label } = metricOf(type)
  return target ? `${label} (${target})` : label
}

const symbols: Record<string, string> = { gt: '>', gte: '≥', lt: '<', lte: '≤' }

/** 指标与阈值连成一句，如“磁盘使用率 (/data) ≥ 80%” */
export const conditionText = (rule: any) => {
  const text = metricText(rule)
  if (isStatusMetric(rule.type)) return text
  const { unit = '' } = metricOf(rule.type)
  const threshold = unit === '%' ? `${rule.threshold}%` : `${rule.threshold} ${unit}`.trim()
  return `${text} ${symbols[rule.operator] ?? rule.operator} ${threshold}`
}

/** 可订阅通知的系统事件 */
export const notifyEvents = () => [
  { label: $gettext('Certificate renewal failed'), value: 'cert_renew' },
  { label: $gettext('Backup failed'), value: 'backup' },
  { label: $gettext('Background task failed'), value: 'task_failed' },
  { label: $gettext('Cron task failed'), value: 'cron_failed' },
  { label: $gettext('Website expired and disabled'), value: 'website_expire' },
  { label: $gettext('Tamper protection blocked'), value: 'tamper' },
  { label: $gettext('Panel health issue'), value: 'health' },
  { label: $gettext('Panel login'), value: 'login' },
  { label: $gettext('Too many failed panel logins'), value: 'login_failed' },
  { label: $gettext('SSH login'), value: 'ssh_login' },
  { label: $gettext('SSH brute-force attempts'), value: 'ssh_bruteforce' },
]
