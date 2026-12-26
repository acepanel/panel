import { Breadcrumb, Input } from 'antd'
import { useRef, useState } from 'react'

import { copyText } from '@/utils/clipboard'
import { message } from '@/utils/feedback'
import { checkPath } from '@/utils/file'
import { $gettext } from '@/utils/gettext'

interface PathBreadcrumbProps {
  value: string
  onChange: (path: string) => void
}

// 目录过深时滚到末尾，露出当前目录
const scrollToEnd = (el: HTMLElement | null) => {
  if (el) el.scrollLeft = el.scrollWidth
}

/** 点路径段跳转，点空白处输入，双击复制 */
export default function PathBreadcrumb({ value, onChange }: PathBreadcrumbProps) {
  const [editing, setEditing] = useState(false)
  const editedAt = useRef(0)
  const segments = value.split('/').filter(Boolean)

  const go = (path: string) => {
    if (path !== value) onChange(path)
  }

  // 补全前导 / 并去掉尾部 /
  const handleCommit = (input: string) => {
    const trimmed = input.trim().replace(/\/+$/, '')
    const path = trimmed.startsWith('/') ? trimmed : `/${trimmed}`
    if (!checkPath(path.slice(1))) {
      message.error($gettext('Invalid path'))
      return
    }
    setEditing(false)
    go(path)
  }

  const handleCopy = () => {
    setEditing(false)
    return copyText(value)
  }

  return (
    <div
      className="min-w-0 flex-1"
      // 第一击已换成输入框，编辑中选词的双击不算
      onDoubleClick={(e) => {
        if (e.timeStamp - editedAt.current < 500) void handleCopy()
      }}
    >
      {editing ? (
        <Input
          autoFocus
          defaultValue={value}
          onFocus={(e) => e.target.select()}
          onPressEnter={(e) => handleCommit(e.currentTarget.value)}
          onBlur={(e) => handleCommit(e.target.value)}
        />
      ) : (
        <div
          key={value}
          ref={scrollToEnd}
          className="flex h-8 cursor-text [scrollbar-width:none] items-center overflow-x-auto rounded-md border border-[var(--ant-color-border)] bg-[var(--ant-color-bg-container)] px-3"
          onClick={(e) => {
            editedAt.current = e.timeStamp
            setEditing(true)
          }}
        >
          <Breadcrumb
            className="whitespace-nowrap [&>ol]:flex-nowrap"
            separator=">"
            items={[$gettext('Root Directory'), ...segments].map((title, index) => ({
              key: index,
              title: (
                <a
                  onClick={(e) => {
                    e.stopPropagation()
                    go(`/${segments.slice(0, index).join('/')}`)
                  }}
                >
                  {title}
                </a>
              ),
            }))}
          />
        </div>
      )}
    </div>
  )
}
