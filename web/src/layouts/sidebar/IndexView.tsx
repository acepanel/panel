import SideLogo from './components/SideLogo'
import SideMenu from './components/SideMenu'
import SideSetting from './components/SideSetting'

export default function IndexView() {
  return (
    <div className="flex h-full flex-col">
      <SideLogo />
      <SideMenu />
      <SideSetting />
    </div>
  )
}
