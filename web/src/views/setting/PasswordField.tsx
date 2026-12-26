import { Form } from 'antd'

import PasswordInput from '@/components/common/PasswordInput'
import { $gettext } from '@/utils/gettext'

/** 面板用户的密码，optional 时留空表示不修改 */
export default function PasswordField({ optional }: { optional?: boolean }) {
  return (
    <Form.Item
      name="password"
      label={$gettext('Password')}
      extra={$gettext(
        '8-20 characters, with at least two of: uppercase letters, lowercase letters, numbers and symbols',
      )}
      rules={[{ required: !optional }, { min: 8, max: 20 }]}
    >
      <PasswordInput
        placeholder={
          optional
            ? $gettext('Leave empty to keep the current password')
            : $gettext('Enter user password')
        }
      />
    </Form.Item>
  )
}
