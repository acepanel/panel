import { useGettext } from 'vue3-gettext'

import { toOptions } from '@/utils/tune'

// frps 与 frpc 共用，认证、日志选项须保持一致
export const authMethodOptions = toOptions(['token', 'oidc'])

export const logLevelOptions = toOptions(['trace', 'debug', 'info', 'warn', 'error'])

export const useBoolOptions = () => {
  const { $gettext } = useGettext()
  return [
    { label: $gettext('Enabled'), value: 'true' },
    { label: $gettext('Disabled'), value: 'false' },
  ]
}
