import { useSyncExternalStore } from 'react'

type Breakpoint = 'mobile' | 'tablet' | 'desktop'

function getBreakpoint(): Breakpoint {
  const width = window.innerWidth
  if (width < 768) return 'mobile'
  if (width < 1024) return 'tablet'
  return 'desktop'
}

function subscribe(onChange: () => void) {
  window.addEventListener('resize', onChange)
  return () => window.removeEventListener('resize', onChange)
}

/** 响应式断点，mobile 与 Tailwind 的 md 断点对齐 */
export function useResponsive() {
  const breakpoint = useSyncExternalStore(subscribe, getBreakpoint)
  return { breakpoint, isMobile: breakpoint === 'mobile' }
}
