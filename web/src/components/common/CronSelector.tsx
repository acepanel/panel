import { Flex, Input, InputNumber, Select, Typography } from 'antd'
import { useState } from 'react'

import { $gettext } from '@/utils/gettext'

import { classifyCron, weekdayNames, type CronType } from './cron'
import CronPreview from './CronPreview'

interface CronSelectorProps {
  value?: string
  onChange?: (value: string) => void
  /** 不提供的类型 */
  exclude?: CronType[]
}

const defaults = {
  nSeconds: 5,
  nMinutes: 30,
  nHours: 2,
  nDays: 3,
  minute: 30,
  hour: 1,
  day: 3,
  month: 1,
  weekday: 1,
  customCron: '* * * * *',
}

type Fields = typeof defaults

interface Schedule {
  /** 依次显示的字段，步长在最前 */
  fields: (keyof Fields)[]
  build: (fields: Fields) => string
}

const schedules: Record<CronType, Schedule> = {
  'every-second': { fields: [], build: () => '* * * * * *' },
  'every-n-seconds': { fields: ['nSeconds'], build: (f) => `*/${f.nSeconds} * * * * *` },
  'every-minute': { fields: [], build: () => '* * * * *' },
  'every-n-minutes': { fields: ['nMinutes'], build: (f) => `*/${f.nMinutes} * * * *` },
  'every-n-hours': {
    fields: ['nHours', 'minute'],
    build: (f) => `${f.minute} */${f.nHours} * * *`,
  },
  'every-n-days': {
    fields: ['nDays', 'hour', 'minute'],
    build: (f) => `${f.minute} ${f.hour} */${f.nDays} * *`,
  },
  'every-hour': { fields: ['minute'], build: (f) => `${f.minute} * * * *` },
  'every-day': { fields: ['hour', 'minute'], build: (f) => `${f.minute} ${f.hour} * * *` },
  'every-week': {
    fields: ['weekday', 'hour', 'minute'],
    build: (f) => `${f.minute} ${f.hour} * * ${f.weekday}`,
  },
  'every-month': {
    fields: ['day', 'hour', 'minute'],
    build: (f) => `${f.minute} ${f.hour} ${f.day} * *`,
  },
  'every-year': {
    fields: ['month', 'day', 'hour', 'minute'],
    build: (f) => `${f.minute} ${f.hour} ${f.day} ${f.month} *`,
  },
  custom: { fields: ['customCron'], build: (f) => f.customCron },
  reboot: { fields: [], build: () => '@reboot' },
}

const parse = (cron: string): { type: CronType; fields: Fields } => {
  if (!cron) return { type: 'every-n-minutes', fields: defaults }
  const { type, n, ...time } = classifyCron(cron)
  const fields = { ...defaults, ...time }
  if (type === 'custom') fields.customCron = cron
  return { type, fields: n ? { ...fields, [schedules[type].fields[0]!]: n } : fields }
}

/** 只在挂载时解析 value，外部换值须改 key */
export default function CronSelector({ value = '', onChange, exclude }: CronSelectorProps) {
  const [{ type, fields }, setModel] = useState(() => parse(value))

  const update = (type: CronType, fields: Fields) => {
    setModel({ type, fields })
    onChange?.(schedules[type].build(fields))
  }

  const options: { label: string; value: CronType }[] = [
    { label: $gettext('Every Second'), value: 'every-second' },
    { label: $gettext('Every N Seconds'), value: 'every-n-seconds' },
    { label: $gettext('Every Minute'), value: 'every-minute' },
    { label: $gettext('Every N Minutes'), value: 'every-n-minutes' },
    { label: $gettext('Every N Hours'), value: 'every-n-hours' },
    { label: $gettext('Every N Days'), value: 'every-n-days' },
    { label: $gettext('Hourly'), value: 'every-hour' },
    { label: $gettext('Daily'), value: 'every-day' },
    { label: $gettext('Weekly'), value: 'every-week' },
    { label: $gettext('Monthly'), value: 'every-month' },
    { label: $gettext('Yearly'), value: 'every-year' },
    { label: $gettext('After Reboot'), value: 'reboot' },
    { label: $gettext('Custom'), value: 'custom' },
  ]

  const renderSelect = (field: 'month' | 'weekday', labels: string[], first: number) => (
    <Select
      key={field}
      className="w-35"
      value={fields[field]}
      options={labels.map((label, index) => ({ label, value: index + first }))}
      onChange={(next) => update(type, { ...fields, [field]: next })}
    />
  )

  const renderNumber = (field: keyof Fields, suffix: string, min: number, max: number) => (
    <InputNumber
      key={field}
      className="w-35"
      value={fields[field] as number}
      min={min}
      max={max}
      precision={0}
      suffix={suffix}
      // 清空时不更新，失焦后恢复原值
      onChange={(next) => next !== null && update(type, { ...fields, [field]: next })}
    />
  )

  const renderField = (field: keyof Fields) => {
    switch (field) {
      case 'nSeconds':
        return renderNumber(field, $gettext('Seconds'), 1, 59)
      case 'nMinutes':
        return renderNumber(field, $gettext('Minutes'), 1, 59)
      case 'nHours':
        return renderNumber(field, $gettext('Hours'), 1, 23)
      case 'nDays':
        return renderNumber(field, $gettext('Days'), 1, 31)
      case 'day':
        return renderNumber(field, $gettext('Day'), 1, 31)
      case 'hour':
        return renderNumber(field, $gettext('Hour'), 0, 23)
      case 'minute':
        return renderNumber(field, $gettext('Minute'), 0, 59)
      case 'weekday':
        return renderSelect(field, weekdayNames(), 0)
      case 'month':
        return renderSelect(
          field,
          Array.from({ length: 12 }, (_, i) =>
            $gettext('Month %{month}', { month: String(i + 1) }),
          ),
          1,
        )
      case 'customCron':
        return (
          <Input
            key={field}
            className="md:w-60"
            value={fields.customCron}
            placeholder={$gettext('Enter Cron expression')}
            onChange={(e) => update(type, { ...fields, customCron: e.target.value })}
          />
        )
    }
  }

  return (
    <Flex vertical gap="small">
      <Flex wrap gap="small">
        <Select
          className="w-full md:w-40"
          value={type}
          options={options.filter((option) => !exclude?.includes(option.value))}
          onChange={(next) => update(next, fields)}
        />
        {schedules[type].fields.map(renderField)}
      </Flex>
      <Typography.Text type="secondary">
        <CronPreview cron={value} />
      </Typography.Text>
    </Flex>
  )
}
