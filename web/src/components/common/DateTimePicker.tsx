import { EditOutlined } from '@ant-design/icons'
import { DatePicker, type DatePickerProps } from 'antd'
import clsx from 'clsx'
import dayjs from 'dayjs'

import { inlineClasses } from '@/components/system/inlineClasses'
import { useResponsive } from '@/hooks/useResponsive'

interface DateTimePickerProps extends Pick<
  DatePickerProps,
  'id' | 'size' | 'className' | 'placeholder' | 'disabled' | 'suffix' | 'variant'
> {
  /** 毫秒时间戳，精确到秒 */
  value?: number | null
  onChange?: (value: number | null) => void
}

/** 选择日期与时间，点“确定”后才触发 onChange。variant 为 borderless 时外观同 InlineInput */
export default function DateTimePicker({
  value,
  onChange,
  variant,
  className,
  suffix,
  ...props
}: DateTimePickerProps) {
  const inline = variant === 'borderless'
  const { isMobile } = useResponsive()

  return (
    <DatePicker
      {...props}
      suffix={suffix ?? (inline ? <EditOutlined className={inlineClasses.icon} /> : undefined)}
      variant={inline ? 'filled' : variant}
      className={clsx(inline && [inlineClasses.root, inlineClasses.quiet], className)}
      // 选中日期时时间取当前时刻，缺省为零点
      showTime={{ defaultOpenValue: dayjs() }}
      // 手机上不弹出软键盘
      inputReadOnly={isMobile}
      value={value ? dayjs(value) : null}
      onChange={(date) => onChange?.(date ? date.startOf('second').valueOf() : null)}
      // 日期与时间并排约 420px，手机上改为上下排列，确定按钮吸底
      classNames={{
        input: inline ? inlineClasses.input : undefined,
        popup: {
          root: 'max-md:[&_.ant-picker-datetime-panel]:flex-col',
          container: 'max-md:max-h-[45vh] max-md:overflow-y-auto',
          footer: 'bg-[var(--ant-color-bg-elevated)] max-md:sticky max-md:bottom-0 max-md:z-1',
        },
      }}
    />
  )
}
