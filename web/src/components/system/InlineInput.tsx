import { EditOutlined, LoadingOutlined } from '@ant-design/icons'
import { useMutation } from '@tanstack/react-query'
import { Input } from 'antd'
import clsx from 'clsx'
import { useState } from 'react'
import { flushSync } from 'react-dom'

import { inlineClasses } from './inlineClasses'

interface InlineInputProps {
  value: string
  onSave: (value: string) => Promise<unknown>
}

/** 行内输入框，失焦或回车保存，Esc 还原，内容未变时不保存 */
export default function InlineInput({ value, onSave }: InlineInputProps) {
  const [draft, setDraft] = useState({ value, text: value })
  if (draft.value !== value) setDraft({ value, text: value })
  const { text } = draft
  const { mutate, isPending, isError, reset } = useMutation({
    mutationFn: (next: string) => onSave(next),
  })

  const setText = (text: string) => {
    setDraft({ value, text })
    reset()
  }

  return (
    <Input
      size="small"
      variant="filled"
      className={clsx(inlineClasses.root, !isError && inlineClasses.quiet)}
      classNames={{ input: inlineClasses.input }}
      title={text}
      value={text}
      disabled={isPending}
      status={isError ? 'error' : undefined}
      suffix={isPending ? <LoadingOutlined /> : <EditOutlined className={inlineClasses.icon} />}
      onChange={(e) => setText(e.target.value)}
      onPressEnter={(e) => {
        if (!e.nativeEvent.isComposing) e.currentTarget.blur()
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || e.nativeEvent.isComposing) return
        // 不关闭所在弹窗
        e.stopPropagation()
        flushSync(() => setText(value))
        e.currentTarget.blur()
      }}
      onBlur={() => {
        if (text !== value) mutate(text)
      }}
    />
  )
}
