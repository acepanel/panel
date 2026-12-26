import { useVisibleMenus } from '@/stores'

import SideLogo from './components/SideLogo'
import SideMenu from './components/SideMenu'
import SideSetting from './components/SideSetting'

export default function IndexView() {
  const menus = useVisibleMenus().filter(({ group }) => group !== 'setting')

  return (
    <div className="flex h-full flex-col">
      <SideLogo />
      <SideMenu menus={menus} className="min-h-0 flex-1 cus-scroll-y" />
      <SideSetting />
    </div>
  )
}
