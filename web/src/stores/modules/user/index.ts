import { create } from 'zustand'

import { useTabStore } from '@/stores/modules/tab'
import { queryClient } from '@/utils/query'
import { toLogin } from '@/utils/router'

interface UserInfo {
  /** 0 表示未登录 */
  id: number
  username: string
}

interface UserState extends UserInfo {
  set: (info: UserInfo) => void
  logout: () => void
  refresh: () => void
}

const empty: UserInfo = { id: 0, username: '' }

// 不持久化，刷新后由登录校验重新获取
export const useUserStore = create<UserState>()((set) => ({
  ...empty,
  set: ({ id, username }) => set({ id, username }),
  logout: () => {
    useTabStore.getState().resetTabs()
    queryClient.clear()
    set(empty)
    toLogin()
  },
  refresh: () => {
    useTabStore.getState().resetTabs()
    set(empty)
    window.location.reload()
  },
}))
