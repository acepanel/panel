import { createContext } from 'react'

import type { CAProvider } from '@/api/panel/cert'

export interface CertOptions {
  algorithms: any[]
  caProviders: CAProvider[]
  dnsProviders: any[]
  websites: { label: string; value: number; domains?: string[] }[]
  accounts: { label: string; value: number }[]
  dns: { label: string; value: number }[]
  /** 以上选项已全部读取，之前弹窗不能取初值 */
  ready: boolean
  error: Error | null
  /** 重新读取失败的选项 */
  retry: () => unknown
}

/** 由 IndexView 提供 */
export const CertContext = createContext<CertOptions>(undefined!)
