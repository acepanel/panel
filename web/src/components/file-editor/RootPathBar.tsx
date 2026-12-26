import { EditOutlined, FolderOpenOutlined } from '@ant-design/icons'
import { Input } from 'antd'
import { useState } from 'react'

import { $gettext } from '@/utils/gettext'

interface RootPathBarProps {
  value: string
  onChange: (path: string) => void
}

/** 文件树的根目录，点击后可输入 */
export default function RootPathBar({ value, onChange }: RootPathBarProps) {
  const [editing, setEditing] = useState(false)

  const handleCommit = (input: string) => {
    setEditing(false)
    if (!input.trim()) return
    const path = `/${input.trim().split('/').filter(Boolean).join('/')}`
    if (path !== value) onChange(path)
  }

  return (
    <div className="flex h-8 shrink-0 items-center border-b border-border-default px-2">
      {editing ? (
        <Input
          autoFocus
          size="small"
          prefix={<FolderOpenOutlined className="text-amber-500" />}
          placeholder={$gettext('Enter path')}
          defaultValue={value}
          onFocus={(e) => e.target.select()}
          onPressEnter={(e) => handleCommit(e.currentTarget.value)}
          onBlur={(e) => handleCommit(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setEditing(false)
          }}
        />
      ) : (
        <div
          className="group flex h-6 min-w-0 flex-1 cursor-pointer items-center gap-1.5 rounded-sm px-2 text-xs text-text-tertiary transition-colors hover:bg-[var(--ant-control-item-bg-hover)]"
          title={value}
          onClick={() => setEditing(true)}
        >
          <FolderOpenOutlined className="text-amber-500" />
          <span className="flex-1 truncate">{value}</span>
          <EditOutlined className="opacity-0 transition-opacity group-hover:opacity-100 pointer-coarse:opacity-100" />
        </div>
      )}
    </div>
  )
}
