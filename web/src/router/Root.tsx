import { useEffect } from 'react'
import { Outlet, useNavigation } from 'react-router'

import { translateTitle } from '@/locales/menu'
import { useThemeStore } from '@/stores'
import { loadingBar } from '@/utils/feedback'

import { useCurrentTitle } from './useCurrentPage'

export default function Root() {
  const title = useCurrentTitle()
  const name = useThemeStore((state) => state.name)
  const navigating = useNavigation().state !== 'idle'

  useEffect(() => {
    document.getElementById('loading')?.remove()
  }, [])

  useEffect(() => {
    if (!navigating) return
    loadingBar.start()
    return loadingBar.finish
  }, [navigating])

  return (
    <>
      <title>{`${translateTitle(title)} | ${name}`}</title>
      <Outlet />
    </>
  )
}
