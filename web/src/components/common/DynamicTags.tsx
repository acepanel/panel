import { Select } from 'antd'

interface DynamicTagsProps {
  value?: string[] | null
  onChange?: (value: string[]) => void
  placeholder?: string
  /** 内容可含空格时只写换行 */
  tokenSeparators?: string[]
}

const defaultSeparators = [',', ';', ' ', '\t', '\n']

/** 回车、失焦或粘贴分隔文本时生成标签 */
export default function DynamicTags({
  tokenSeparators = defaultSeparators,
  ...props
}: DynamicTagsProps) {
  return (
    <Select
      mode="tags"
      open={false}
      suffix={null}
      tokenSeparators={tokenSeparators}
      className="w-full"
      {...props}
    />
  )
}
