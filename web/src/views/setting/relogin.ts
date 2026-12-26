import { useUserStore } from '@/stores'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'

/** 改了自己的密码后调用，后端已清除该用户的全部会话 */
export function relogin() {
  const { username, logout } = useUserStore.getState()
  // 登录页记住的旧密码不再可用
  if (localStorage.getItem('loginInfo')) {
    localStorage.setItem('loginInfo', JSON.stringify({ username, password: '' }))
  }
  message.success($gettext('Password changed, please log in again'))
  logout()
}
