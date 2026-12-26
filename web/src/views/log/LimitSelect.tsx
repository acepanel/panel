import { Select } from 'antd'

import { $gettext } from '@/utils/gettext'

interface LimitSelectProps {
  value: number
  onChange: (value: number) => void
  /** 在已取条目中过滤时，显示符合的和已取的条数 */
  matched?: string
}

export default function LimitSelect({ value, onChange, matched }: LimitSelectProps) {
  return (
    <Select
      className="md:w-48"
      classNames={{ prefix: 'text-text-secondary' }}
      prefix={`${$gettext('Show entries')}:`}
      options={[
        { label: '100', value: 100 },
        { label: '200', value: 200 },
        { label: '500', value: 500 },
        { label: '1000', value: 1000 },
      ]}
      labelRender={({ label }) => matched || label}
      value={value}
      onChange={onChange}
    />
  )
}
