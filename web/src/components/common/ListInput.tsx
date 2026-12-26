import { Input } from 'antd'
import type { ClipboardEvent } from 'react'
import { flushSync } from 'react-dom'

import DynamicInput, { type DynamicInputProps } from './DynamicInput'

interface ListInputProps extends Pick<
  DynamicInputProps<string>,
  'id' | 'value' | 'onChange' | 'min' | 'disabled' | 'placeholder'
> {
  /** 粘贴内容的拆分规则 */
  separator?: RegExp
}

/** 字符串列表，至少显示一行，粘贴、回车或失焦时把多项自动拆成多行，失焦时去掉首尾空格 */
export default function ListInput({
  value,
  onChange,
  disabled,
  placeholder,
  separator = /[\s,;]+/,
  ...props
}: ListInputProps) {
  const items = value?.length ? value : ['']

  const split = (text: string) =>
    text
      .split(separator)
      .map((part) => part.trim())
      .filter(Boolean)

  // 展开成多行并去重
  const expand = (index: number, parts: string[]) =>
    onChange?.([...new Set(items.toSpliced(index, 1, ...parts))].filter(Boolean))

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>, index: number) => {
    const parts = split(e.clipboardData.getData('text'))
    if (parts.length < 2) return
    e.preventDefault()
    const { value: text, selectionStart, selectionEnd } = e.currentTarget
    // 选区以外的原有内容各自成行
    const before = split(text.slice(0, selectionStart ?? 0))
    const after = split(text.slice(selectionEnd ?? text.length))
    expand(index, [...before, ...parts, ...after])
  }

  // 手动输入的多项等失焦再拆，避免打断输入
  const handleBlur = (index: number) => {
    const text = items[index] ?? ''
    const parts = split(text)
    if (parts.length < 2) {
      const [part = ''] = parts
      if (part !== text) onChange?.(items.with(index, part))
      return
    }
    const apply = () => expand(index, parts)
    // 点击引起的失焦等松开再拆，否则按钮移位会丢掉这次点击
    if (document.querySelector(':active')) {
      window.addEventListener('mouseup', apply, { capture: true, once: true })
    } else apply()
  }

  // 先拆本行，焦点移到拆出的最后一行之后
  const handleEnter = (index: number) => {
    const parts = split(items[index] ?? '')
    if (parts.length > 1) flushSync(() => expand(index, parts))
    return Math.max(1, parts.length)
  }

  return (
    <DynamicInput
      {...props}
      value={items}
      onChange={onChange}
      disabled={disabled}
      onEnter={handleEnter}
    >
      {(item, update, index) => (
        <Input
          value={item}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => update(e.target.value)}
          onPaste={(e) => handlePaste(e, index)}
          onBlur={() => handleBlur(index)}
        />
      )}
    </DynamicInput>
  )
}
