import type { DataRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'

import { useThemeStore } from '@/stores'

export default function App({ router }: { router: DataRouter }) {
  const locale = useThemeStore((state) => state.locale)
  // 文案不是响应式的，换语言时整棵重新挂载
  return <RouterProvider key={locale} router={router} />
}
