import { KeyOutlined, LogoutOutlined } from '@ant-design/icons'
import { Button, Dropdown } from 'antd'
import { lazy, Suspense, useState } from 'react'

import user from '@/api/panel/user'
import { useUserStore } from '@/stores'
import { confirmAction } from '@/utils/confirm'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'

const PasswordModal = lazy(() => import('@/views/setting/PasswordModal'))

export default function UserAvatar() {
  const username = useUserStore((state) => state.username)
  // 首次打开时才加载弹窗
  const [passwordOpen, setPasswordOpen] = useState<boolean>()

  const handleLogout = () =>
    confirmAction({
      type: 'info',
      title: $gettext('Logout'),
      okText: $gettext('Logout'),
      content: $gettext('Confirm logout?'),
      onConfirm: async () => {
        await user.logout()
        message.success($gettext('Logged out successfully!'))
        useUserStore.getState().logout()
      },
    })

  return (
    <>
      <Dropdown
        trigger={['click']}
        menu={{
          items: [
            {
              key: 'changePassword',
              label: $gettext('Change Password'),
              icon: <KeyOutlined />,
              onClick: () => setPasswordOpen(true),
            },
            {
              key: 'logout',
              label: $gettext('Logout'),
              icon: <LogoutOutlined />,
              onClick: handleLogout,
            },
          ],
        }}
      >
        <Button type="text" size="large" className="text-base">
          <span className="max-w-30 truncate">{username || $gettext('Unknown')}</span>
        </Button>
      </Dropdown>
      {passwordOpen !== undefined && (
        <Suspense fallback={null}>
          <PasswordModal open={passwordOpen} onOpenChange={setPasswordOpen} />
        </Suspense>
      )}
    </>
  )
}
