import { useLoadingBar } from '@/utils/feedback/loadingBar'

export default function LoadingBar() {
  const { round, active } = useLoadingBar()
  if (!round) return null
  return (
    <div
      key={round}
      className={`pointer-events-none fixed inset-x-0 top-0 z-2000 h-0.5 origin-left bg-brand ${
        active
          ? 'scale-x-90 transition-transform duration-8000 ease-out starting:scale-x-0'
          : 'opacity-0 transition-all duration-300'
      }`}
    />
  )
}
