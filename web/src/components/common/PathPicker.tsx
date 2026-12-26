import { FolderOpenOutlined } from '@ant-design/icons'
import { Button, Input, Space, type InputProps } from 'antd'
import { useState } from 'react'

import { dirname } from '@/utils/file'
import { $gettext } from '@/utils/gettext'

import PathSelector from './PathSelector'

interface PathPickerProps extends Pick<InputProps, 'id' | 'placeholder'> {
  value?: string
  onChange?: (value: string) => void
  /** true 只选目录，false 只选文件 */
  dir: boolean
  /** 不是绝对路径时从哪个目录开始选，缺省为 / */
  fallback?: string
}

/** 可手填也可浏览选择的路径输入框 */
export default function PathPicker({
  value,
  onChange,
  dir,
  fallback = '/',
  ...props
}: PathPickerProps) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <Space.Compact block>
        <Input {...props} value={value} onChange={(e) => onChange?.(e.target.value)} />
        <Button
          icon={<FolderOpenOutlined />}
          title={dir ? $gettext('Select Directory') : $gettext('Select File')}
          onClick={() => setOpen(true)}
        />
      </Space.Compact>
      <PathSelector
        open={open}
        onOpenChange={setOpen}
        path={value?.startsWith('/') ? (dir ? value : dirname(value)) : fallback}
        dir={dir}
        onSelect={(path) => onChange?.(path)}
      />
    </>
  )
}
