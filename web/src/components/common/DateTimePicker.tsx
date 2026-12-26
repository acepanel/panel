import { EditOutlined } from '@ant-design/icons'
import { DatePicker, type DatePickerProps } from 'antd'
import clsx from 'clsx'
import dayjs from 'dayjs'

import { useResponsive } from '@/hooks/useResponsive'

import styles from '@/components/system/InlineInput.module.css'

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
      suffix={suffix ?? (inline ? <EditOutlined className={styles.icon} /> : undefined)}
      variant={inline ? undefined : variant}
      className={clsx(inline && styles.inline, className)}
      // 选中日期时时间取当前时刻，缺省为零点
      showTime={{ defaultOpenValue: dayjs() }}
      // 手机上不弹出软键盘
      inputReadOnly={isMobile}
      value={value ? dayjs(value) : null}
      onChange={(date) => onChange?.(date ? date.startOf('second').valueOf() : null)}
      // 日期与时间并排约 420px，手机上改为上下排列，确定按钮吸底
      classNames={{
        popup: {
          root: 'max-md:[&_.ant-picker-datetime-panel]:flex-col',
          container: 'max-md:max-h-[45vh] max-md:overflow-y-auto',
          footer: 'bg-[var(--ant-color-bg-elevated)] max-md:sticky max-md:bottom-0 max-md:z-1',
        },
      }}
    />
  )
}
