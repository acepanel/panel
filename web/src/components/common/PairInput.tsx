import { Input } from 'antd'
import type { ClipboardEvent } from 'react'

import DynamicInput, { type DynamicInputProps } from './DynamicInput'

export interface Pair {
  key: string
  value: string
}

interface PairInputProps extends Pick<DynamicInputProps<Pair>, 'id' | 'value' | 'onChange'> {
  keyPlaceholder?: string
  valuePlaceholder?: string
  separator?: string
}

/** 按第一个等号拆，忽略空行、注释、export 前缀和值两端的引号 */
const parsePairs = (text: string): Pair[] =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => {
      const [, key = line, value = ''] = line.match(/^([^=]*)=(.*)$/) ?? []
      return {
        key: key.replace(/^export\s+/, '').trim(),
        value: value.trim().replace(/^(["'])(.*)\1$/, '$2'),
      }
    })

/** 键值对列表，粘贴多行 KEY=VALUE 时自动拆成多行 */
export default function PairInput({
  value,
  onChange,
  keyPlaceholder,
  valuePlaceholder,
  separator = '=',
  ...props
}: PairInputProps) {
  const handlePaste = (e: ClipboardEvent, index: number) => {
    const pairs = parsePairs(e.clipboardData.getData('text'))
    if (pairs.length < 2) return
    e.preventDefault()
    const items = value ?? []
    const blank = !items[index]?.key && !items[index]?.value
    onChange?.(items.toSpliced(blank ? index : index + 1, blank ? 1 : 0, ...pairs))
  }

  return (
    <DynamicInput<Pair>
      {...props}
      value={value}
      onChange={onChange}
      onCreate={() => ({ key: '', value: '' })}
    >
      {(item, update, index) => (
        // 手机上键值各占一行，否则放不下
        <div
          className="flex items-center gap-2 max-md:flex-col max-md:pb-2"
          onPaste={(e) => handlePaste(e, index)}
        >
          <Input
            className="flex-1"
            value={item.key}
            placeholder={keyPlaceholder}
            onChange={(e) => update({ ...item, key: e.target.value })}
          />
          <span className="max-md:hidden">{separator}</span>
          <Input
            className="flex-1"
            value={item.value}
            placeholder={valuePlaceholder}
            onChange={(e) => update({ ...item, value: e.target.value })}
          />
        </div>
      )}
    </DynamicInput>
  )
}
