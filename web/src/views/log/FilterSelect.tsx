import { Select } from 'antd'

import { $gettext } from '@/utils/gettext'

interface FilterSelectProps {
  label: string
  /** 不含“全部”，选中“全部”时值为空字符串 */
  options: { label: string; value: string }[]
  value: string
  onChange: (value: string) => void
  className?: string
}

export default function FilterSelect({
  label,
  options,
  value,
  onChange,
  className = 'md:w-40',
}: FilterSelectProps) {
  return (
    <Select
      className={className}
      classNames={{ prefix: 'text-text-secondary' }}
      prefix={`${label}:`}
      popupMatchSelectWidth={false}
      showSearch={options.length > 10 && { optionFilterProp: 'label' }}
      options={[{ label: $gettext('All'), value: '' }, ...options]}
      value={value}
      onChange={onChange}
    />
  )
}
