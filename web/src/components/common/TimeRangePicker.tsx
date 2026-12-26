import { Flex, Segmented, Select } from 'antd'
import { useState } from 'react'

import { useResponsive } from '@/hooks/useResponsive'
import { $gettext } from '@/utils/gettext'

import DateRangePicker from './DateRangePicker'

interface TimeRangePickerProps<P extends string> {
  /** 不含自定义 */
  presets: { label: string; value: P }[]
  value: P | 'custom'
  /** 自定义时日期框的初值 */
  range?: [number, number]
  /** 选自定义时带上所选范围 */
  onChange: (value: P | 'custom', range?: [number, number]) => void
}

/** 预设时间范围，选“自定义”时弹出日期面板，选完才生效 */
export default function TimeRangePicker<P extends string>({
  presets,
  value,
  range,
  onChange,
}: TimeRangePickerProps<P>) {
  const { isMobile } = useResponsive()
  const [picking, setPicking] = useState(false)

  const controlProps = {
    value: picking ? 'custom' : value,
    options: [...presets, { label: $gettext('Custom'), value: 'custom' as const }],
    onChange: (next: P | 'custom') => {
      setPicking(next === 'custom')
      if (next !== 'custom') onChange(next)
    },
  }

  return (
    // 手机上下拉、日期框与旁边的控件一起排列
    <Flex wrap gap="small" className="font-normal max-md:contents">
      {isMobile ? (
        <Select className="min-w-32 flex-1" {...controlProps} />
      ) : (
        <Segmented {...controlProps} />
      )}
      {(picking || value === 'custom') && (
        <DateRangePicker
          className="w-62 max-md:flex-[1_1_calc(100%-2.5rem)]"
          defaultOpen={picking}
          allowClear={false}
          value={range}
          onChange={(next) => next && onChange('custom', next)}
          // 没有选完就收起时恢复原来的选项
          onOpenChange={(open) => !open && setPicking(false)}
        />
      )}
    </Flex>
  )
}
