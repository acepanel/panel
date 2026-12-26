import dayjs from 'dayjs'

import { $gettext } from '@/utils/gettext'

interface CertStatus {
  tone: 'success' | 'warning' | 'error'
  text: string
}

// 与证书自动续签提前的天数一致
const EXPIRING_DAYS = 30

/** 按到期时间判断证书状态，tone 可直接用作 Tag、Badge 的状态色 */
export function certStatus(notAfter: string): CertStatus {
  const remaining = dayjs(notAfter).diff(undefined, 'day', true)
  // 不足一天按一天计
  const days = Math.max(1, Math.ceil(Math.abs(remaining)))
  if (remaining <= 0) {
    return { tone: 'error', text: $gettext('Expired %{ days } days ago', { days }) }
  }
  return {
    tone: days <= EXPIRING_DAYS ? 'warning' : 'success',
    text: $gettext('Expires in %{ days } days', { days }),
  }
}
