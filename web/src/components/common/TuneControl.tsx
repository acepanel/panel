import { Input, InputNumber, Select, Space, Switch } from 'antd'

import { unitOptions, type TuneField } from '@/utils/tune'

interface TuneControlProps extends Omit<TuneField, 'key' | 'label' | 'heading'> {
  id?: string
  value?: any
  onChange?: (value: any) => void
}

/** 参数调优的输入控件，number / size 表示不了的值保留原文，用文本框编辑 */
export default function TuneControl({
  type,
  placeholder,
  min,
  max,
  suffix,
  units = [],
  options,
  password,
  id,
  value,
  onChange,
}: TuneControlProps) {
  if (type === 'switch') return <Switch id={id} checked={value} onChange={onChange} />

  if (type === 'select') {
    return <Select id={id} allowClear options={options} value={value} onChange={onChange} />
  }

  if (type === 'number' && typeof value !== 'string') {
    return (
      <InputNumber
        id={id}
        className="w-full"
        placeholder={placeholder}
        min={min}
        max={max}
        suffix={suffix}
        value={value}
        onChange={onChange}
      />
    )
  }

  if (type === 'size' && typeof value !== 'string') {
    return (
      <Space.Compact block>
        <InputNumber
          id={id}
          className="flex-1"
          placeholder={placeholder}
          min={min}
          max={max}
          value={value.num}
          onChange={(num) => onChange?.({ ...value, num })}
        />
        <Select
          className="w-20"
          options={unitOptions(units)}
          value={value.unit}
          onChange={(unit) => onChange?.({ ...value, unit })}
        />
      </Space.Compact>
    )
  }

  const TextInput = password ? Input.Password : Input
  return (
    <TextInput
      id={id}
      autoComplete={password ? 'new-password' : undefined}
      placeholder={placeholder}
      value={value}
      onChange={(e) => onChange?.(e.target.value)}
    />
  )
}
