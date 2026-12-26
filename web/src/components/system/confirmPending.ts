import { createContext } from 'react'

/** 确认操作未结束时，触发它的 AppButton 保持加载 */
export const ConfirmPendingContext = createContext(false)
