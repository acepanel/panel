import { redirect, type MiddlewareFunction } from 'react-router'

import user from '@/api/panel/user'
import { useUserStore } from '@/stores'
import { loginPath } from '@/utils/router'

let checking: Promise<boolean> | undefined

/** 能取到用户信息即已登录，启动时提前调用，结果由 authGuard 沿用 */
export function checkLogin() {
  checking ??= user
    .info({ noAlert: true })
    .then((info: any) => {
      useUserStore.getState().set(info)
      return true
    })
    .catch(() => false)
  return checking!
}

export const authGuard: MiddlewareFunction = async ({ url }) => {
  if (useUserStore.getState().id) return
  const loggedIn = await checkLogin()
  checking = undefined
  if (!loggedIn) throw redirect(loginPath(url))
}
