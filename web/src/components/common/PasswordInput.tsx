import { CopyOutlined } from '@ant-design/icons'
import { Button, Input, Space } from 'antd'

import { copyText } from '@/utils/clipboard'
import { generateRandomString } from '@/utils/common'
import { $gettext } from '@/utils/gettext'

interface PasswordInputProps {
  id?: string
  value?: string
  onChange?: (value: string) => void
  placeholder?: string
  /** 填写外部服务已有的密码时传 false */
  generate?: boolean
}

/** 可复制的密码输入框，缺省带生成按钮 */
export default function PasswordInput({
  id,
  value = '',
  onChange,
  placeholder,
  generate = true,
}: PasswordInputProps) {
  const handleCopy = () => copyText(value)

  return (
    <Space.Compact block>
      <Input.Password
        id={id}
        autoComplete="new-password"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange?.(e.target.value)}
      />
      <Button
        icon={<CopyOutlined />}
        title={$gettext('Copy')}
        aria-label={$gettext('Copy')}
        disabled={!value}
        onClick={handleCopy}
      />
      {generate && (
        <Button onClick={() => onChange?.(generateRandomString(16))}>{$gettext('Generate')}</Button>
      )}
    </Space.Compact>
  )
}
