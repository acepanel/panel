import { use, type ReactNode } from 'react'

import LoadState from '@/components/system/LoadState'

import { CertContext } from './certContext'

/** 弹窗内容，表单初值取自选项，选项齐了才显示 */
export default function OptionsGate({ children }: { children: ReactNode }) {
  const { ready, error, retry } = use(CertContext)
  return ready ? children : <LoadState error={error} onRetry={retry} />
}
