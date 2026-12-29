import '@/styles/index.css'
import { StrictMode, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'

import home from '@/api/panel/home'
import AppProvider from '@/components/common/AppProvider'
import { createRouter, preload } from '@/router'
import { usePermissionStore, useThemeStore } from '@/stores'
import { HttpError } from '@/utils/http'
import { migrateRememberedLogin } from '@/utils/rememberLogin'

import App from './App'

async function setupPanel() {
  const { locale, setLocale } = useThemeStore.getState()
  // 请求失败时沿用本地设置继续启动
  const [data] = await Promise.all([home.panel().catch(() => null), setLocale(locale)])
  if (!data) return

  if (data.locale !== locale) await setLocale(data.locale)
  useThemeStore.setState({ name: data.name, logo: data.custom_logo || '' })
  usePermissionStore.setState({ hiddenRoutes: data.hidden_menu || [] })
}

// 请求错误已由 http 提示，表单校验错误显示在字段下方
window.addEventListener('unhandledrejection', (event) => {
  if (event.reason instanceof HttpError || event.reason?.errorFields) event.preventDefault()
})

const root = createRoot(document.getElementById('app')!)
const render = (children: ReactNode) =>
  root.render(
    <StrictMode>
      <AppProvider>{children}</AppProvider>
    </StrictMode>,
  )

// 先挂载反馈容器，启动阶段的请求出错也能弹框
flushSync(() => render(null))
preload()
await Promise.all([setupPanel(), migrateRememberedLogin()])
render(<App router={createRouter()} />)
