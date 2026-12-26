import { InputNumber, Select, Space } from 'antd'
import { useState } from 'react'

import { SECOND } from '@/utils/common'
import { $gettext } from '@/utils/gettext'

type Unit = 's' | 'm' | 'h'

const factors: Record<Unit, number> = { s: SECOND, m: 60 * SECOND, h: 3600 * SECOND }

const inferUnit = (ns: number): Unit => {
  if (!(ns > 0)) return 's'
  if (ns % factors.h === 0) return 'h'
  if (ns % factors.m === 0) return 'm'
  return 's'
}

interface DurationInputProps {
  /** 纳秒 */
  value?: number
  onChange?: (value: number) => void
  min?: number
  max?: number
  placeholder?: string
}

/** 时长输入框，值以纳秒计 */
export default function DurationInput({ value = 0, onChange, ...props }: DurationInputProps) {
  // 切换单位只改显示，不改纳秒值
  const [unit, setUnit] = useState(() => inferUnit(value))

  return (
    <Space.Compact block>
      <InputNumber
        {...props}
        className="flex-1"
        value={value > 0 ? value / factors[unit] : null}
        onChange={(next) => onChange?.(next && next > 0 ? Math.round(next * factors[unit]) : 0)}
      />
      <Select<Unit>
        className="w-25"
        value={unit}
        options={[
          { label: $gettext('Seconds'), value: 's' },
          { label: $gettext('Minutes'), value: 'm' },
          { label: $gettext('Hours'), value: 'h' },
        ]}
        onChange={setUnit}
      />
    </Space.Compact>
  )
}
