import { useResponsive } from '@/hooks/useResponsive'
import AppTab from '@/layouts/tab/IndexView'
import { translateTitle } from '@/locales/menu'
import { useCurrentTitle } from '@/router/useCurrentPage'

import FullScreen from './components/FullScreen'
import MenuCollapse from './components/MenuCollapse'
import ReloadPage from './components/ReloadPage'
import StickyNote from './components/StickyNote'
import TaskStatus from './components/TaskStatus'
import ThemeMode from './components/ThemeMode'
import UserAvatar from './components/UserAvatar'

export default function IndexView() {
  const { isMobile } = useResponsive()
  const title = useCurrentTitle()

  return (
    <>
      {isMobile ? (
        <>
          <MenuCollapse />
          <span className="min-w-0 flex-1 truncate text-lg font-semibold">
            {translateTitle(title)}
          </span>
        </>
      ) : (
        <AppTab />
      )}
      <div className="flex shrink-0 items-center md:gap-2 md:pl-4">
        <TaskStatus />
        <StickyNote />
        {!isMobile && (
          <>
            <ReloadPage />
            <FullScreen />
          </>
        )}
        <ThemeMode />
        <UserAvatar />
      </div>
    </>
  )
}
