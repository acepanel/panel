import { $gettext } from '@/utils/gettext'

export type CronType =
  | 'every-second'
  | 'every-n-seconds'
  | 'every-minute'
  | 'every-n-minutes'
  | 'every-n-hours'
  | 'every-n-days'
  | 'every-hour'
  | 'every-day'
  | 'every-week'
  | 'every-month'
  | 'every-year'
  | 'reboot'
  | 'custom'

interface CronPattern {
  type: CronType
  // every-n-* 的步长
  n?: number
  minute?: number
  hour?: number
  day?: number
  month?: number
  weekday?: number
}

// 下标与 cron 的星期一致，0 为周日
export const weekdayNames = () => [
  $gettext('Sunday'),
  $gettext('Monday'),
  $gettext('Tuesday'),
  $gettext('Wednesday'),
  $gettext('Thursday'),
  $gettext('Friday'),
  $gettext('Saturday'),
]

// 字段归为 *、n（数字）、/（步长）或 ?（其他）
const shapeOf = (field: string) =>
  field === '*' ? '*' : /^\d+$/.test(field) ? 'n' : /^\*\/[1-9]\d*$/.test(field) ? '/' : '?'

// 键为各字段形态拼成的签名，未命中的归为 custom
const PATTERNS: Record<string, CronType> = {
  '* * * * * *': 'every-second',
  '/ * * * * *': 'every-n-seconds',
  '* * * * *': 'every-minute',
  '/ * * * *': 'every-n-minutes',
  'n / * * *': 'every-n-hours',
  'n n / * *': 'every-n-days',
  'n * * * *': 'every-hour',
  'n n * * *': 'every-day',
  'n n * * n': 'every-week',
  'n n n * *': 'every-month',
  'n n n n *': 'every-year',
}

const FIELDS = ['minute', 'hour', 'day', 'month', 'weekday'] as const

// 表单无法无损表达的归为 custom
export function classifyCron(cron: string): CronPattern {
  const expr = cron.trim()
  if (expr === '@reboot') return { type: 'reboot' }

  const fields = expr.split(/\s+/)
  const type = PATTERNS[fields.map(shapeOf).join(' ')]
  if (!type) return { type: 'custom' }

  const pattern: CronPattern = { type }
  // 秒级表达式多一个前导字段，须从末尾对齐
  fields.slice(-5).forEach((field, i) => {
    const name = FIELDS[i]
    if (name && shapeOf(field) === 'n') pattern[name] = Number(field)
  })
  // 有些系统用 7 表示周日
  if (pattern.weekday === 7) pattern.weekday = 0
  const step = fields.find((field) => shapeOf(field) === '/')
  if (step) pattern.n = Number(step.slice(2))
  return pattern
}
