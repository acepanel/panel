import { SearchOutlined } from '@ant-design/icons'
import { useDebounceFn } from 'ahooks'
import { Input, type InputProps } from 'antd'

import { $gettext } from '@/utils/gettext'

interface SearchInputProps extends Pick<InputProps, 'defaultValue' | 'className'> {
  placeholder?: string
  onSearch: (keyword: string) => void
  /** 输入时不搜索，用于写到一半会报错的查询语句 */
  manual?: boolean
}

/** 列表搜索框，停止输入 300ms 后搜索，回车和清空立即搜索 */
export default function SearchInput({
  placeholder = $gettext('Search'),
  onSearch,
  manual,
  className = 'md:w-60',
  ...props
}: SearchInputProps) {
  const { run, cancel } = useDebounceFn(onSearch, { wait: 300 })

  const searchNow = (keyword: string) => {
    cancel()
    onSearch(keyword)
  }

  const handleInput = (keyword: string) => {
    if (!keyword) searchNow('')
    else if (!manual) run(keyword)
  }

  return (
    <Input
      {...props}
      allowClear
      className={className}
      prefix={<SearchOutlined className="text-text-tertiary" />}
      placeholder={placeholder}
      enterKeyHint="search"
      onChange={(e) => {
        if (!(e.nativeEvent as InputEvent).isComposing) handleInput(e.target.value.trim())
      }}
      onCompositionEnd={(e) => handleInput(e.currentTarget.value.trim())}
      onPressEnter={(e) => {
        if (!e.nativeEvent.isComposing) searchNow(e.currentTarget.value.trim())
      }}
    />
  )
}
