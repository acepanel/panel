import { DatePicker } from 'antd'
import dayjs from 'dayjs'
import type { ComponentProps } from 'react'

import { useResponsive } from '@/hooks/useResponsive'

type RangePickerProps = ComponentProps<typeof DatePicker.RangePicker>

interface DateRangePickerProps extends Pick<
  RangePickerProps,
  'allowClear' | 'className' | 'defaultOpen' | 'onOpenChange'
> {
  /** 毫秒时间戳，起始日零点到结束日末尾 */
  value?: [number, number] | null
  onChange?: (value: [number, number] | null) => void
}

export default function DateRangePicker({ value, onChange, ...props }: DateRangePickerProps) {
  const { isMobile } = useResponsive()

  return (
    <DatePicker.RangePicker
      {...props}
      // 手机上不弹出软键盘
      inputReadOnly={isMobile}
      value={value ? [dayjs(value[0]), dayjs(value[1])] : null}
      onChange={(range) =>
        onChange?.(
          range?.[0] && range[1]
            ? [range[0].startOf('day').valueOf(), range[1].endOf('day').valueOf()]
            : null,
        )
      }
      // 双月面板宽约 580px，手机上改为上下排列
      classNames={{
        popup: {
          container: 'max-md:max-h-[45vh] max-md:overflow-y-auto',
          root: 'max-md:[&_.ant-picker-panels]:flex-col',
        },
      }}
    />
  )
}
