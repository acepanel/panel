import { CopyOutlined, EyeInvisibleOutlined, EyeOutlined } from '@ant-design/icons'
import { Button, Flex, Typography } from 'antd'
import { useState } from 'react'

import { copyText } from '@/utils/clipboard'
import { $gettext } from '@/utils/gettext'

interface PasswordCellProps {
  value: string
  /** 没有密码时的说明 */
  placeholder?: string
}

/** 只读密码，平时隐藏，可查看与复制 */
export default function PasswordCell({ value, placeholder }: PasswordCellProps) {
  const [visible, setVisible] = useState(false)
  if (!value) {
    return placeholder ? <Typography.Text type="secondary">{placeholder}</Typography.Text> : '-'
  }

  const handleCopy = () => copyText(value)

  return (
    <Flex align="center">
      <span className="min-w-0 pe-1 font-mono text-xs/4 break-all">
        {visible ? value : '•'.repeat(6)}
      </span>
      <Button
        type="text"
        size="small"
        className="shrink-0 max-md:size-8"
        icon={visible ? <EyeOutlined /> : <EyeInvisibleOutlined />}
        title={$gettext('View')}
        aria-label={$gettext('View')}
        aria-pressed={visible}
        onClick={() => setVisible(!visible)}
      />
      <Button
        type="text"
        size="small"
        className="shrink-0 max-md:size-8"
        icon={<CopyOutlined />}
        title={$gettext('Copy')}
        aria-label={$gettext('Copy')}
        onClick={handleCopy}
      />
    </Flex>
  )
}
