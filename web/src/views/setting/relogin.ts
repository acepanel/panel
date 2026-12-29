import { useUserStore } from '@/stores'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { forgetLogin } from '@/utils/rememberLogin'

/** 改了自己的密码后调用，后端已清除该用户的全部会话 */
export async function relogin() {
  await forgetLogin()
  message.success($gettext('Password changed, please log in again'))
  useUserStore.getState().logout()
}
