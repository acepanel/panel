import { useTabStore } from '@/stores'
import { toLogin } from '@/utils'

export interface UserInfo {
  id?: string
  username?: string
}

export const useUserStore = defineStore('user', {
  state: (): UserInfo => {
    return {
      id: '',
      username: '',
    }
  },
  actions: {
    set(info: UserInfo) {
      this.id = info.id
      this.username = info.username
    },
    logout() {
      const { resetTabs } = useTabStore()
      resetTabs()
      this.$reset()
      toLogin()
    },
    refresh() {
      const { resetTabs } = useTabStore()
      resetTabs()
      this.$reset()
      window.location.reload()
    },
  },
  persist: true,
})
