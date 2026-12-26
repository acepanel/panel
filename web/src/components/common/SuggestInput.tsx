import { AutoComplete, type AutoCompleteProps } from 'antd'

interface SuggestInputProps extends Omit<
  AutoCompleteProps,
  'options' | 'showSearch' | 'defaultActiveFirstOption' | 'onInputKeyDown'
> {
  options: { label?: string; value: string }[]
  /** 按输入内容筛选候选，候选较多时用 */
  filter?: boolean
}

/** 可从候选中选，也可直接填写 */
export default function SuggestInput({ options, filter, ...props }: SuggestInputProps) {
  // 已是某个候选时仍列出全部
  const matches = (input: string, option?: { value?: string }) =>
    options.some(({ value }) => value === input) ||
    !!option?.value?.toLowerCase().includes(input.trim().toLowerCase())

  return (
    <AutoComplete
      {...props}
      options={options}
      showSearch={{ filterOption: filter && matches }}
      defaultActiveFirstOption={false}
      // 缺省按 Tab 会换成高亮的候选
      onInputKeyDown={(e) => e.key === 'Tab' && e.stopPropagation()}
    />
  )
}
