import dayjs from 'dayjs'

import { $gettext } from '@/utils/gettext'

export function isThenable(val: unknown): val is PromiseLike<unknown> {
  return typeof (val as PromiseLike<unknown> | undefined)?.then === 'function'
}

export function wrapIPv6(host: string): string {
  return host.includes(':') && !host.startsWith('[') ? `[${host}]` : host
}

/** IP 或网段的地址类型 */
export const ipFamily = (address: string) => (address.includes(':') ? 'ipv6' : 'ipv4')

export function formatDateTime(time?: any, format = 'YYYY-MM-DD HH:mm:ss') {
  return dayjs(time || undefined).format(format)
}

/** Go time.Duration 在 JSON 中以纳秒表示 */
export const SECOND = 1000000000

/** 格式化持续时间，为 0 的高位单位省略 */
export function formatDuration(seconds: number) {
  const d = Math.floor(seconds / 86400)
  const h = Math.floor((seconds % 86400) / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = Math.floor(seconds % 60)
  // 提取工具无法识别模板字符串中的 $gettext
  const parts: string[] = []
  if (d > 0) parts.push(d + ' ' + $gettext('days'))
  if (h > 0) parts.push(h + ' ' + $gettext('hours'))
  if (m > 0) parts.push(m + ' ' + $gettext('min'))
  parts.push(s + ' ' + $gettext('sec'))
  return parts.join(' ')
}

/** 表格内的简短时长，取最大的两级单位，如 45s、3m12s、2h5m、8d2h */
export function formatShortDuration(seconds: number) {
  if (!seconds || seconds <= 0) return '-'
  const parts = [
    { unit: 'd', value: Math.floor(seconds / 86400) },
    { unit: 'h', value: Math.floor(seconds / 3600) % 24 },
    { unit: 'm', value: Math.floor(seconds / 60) % 60 },
    { unit: 's', value: seconds % 60 },
  ]
  const first = parts.findIndex(({ value }) => value > 0)
  return parts
    .slice(first, first + 2)
    .filter(({ value }) => value > 0)
    .map(({ unit, value }) => `${value}${unit}`)
    .join('')
}

/** 转为秒级时间戳 */
export const toTimestamp = (time: any) => dayjs(time).valueOf() / 1000

/** 与上一周期相比的变化率，上一周期为零时按 100% 计 */
export function formatChange(current: number, previous: number) {
  if (current === previous) return current === 0 ? '-' : '0%'
  const percent = previous === 0 ? 100 : ((current - previous) / previous) * 100
  return `${percent > 0 ? '+' : ''}${percent.toFixed(1)}%`
}

export function generateRandomString(length: number) {
  const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  // 丢弃超出整倍数的字节，避免取模偏差
  const limit = Math.floor(256 / characters.length) * characters.length
  let result = ''
  while (result.length < length) {
    for (const byte of crypto.getRandomValues(new Uint8Array(length - result.length))) {
      if (byte < limit) result += characters[byte % characters.length]
    }
  }
  return result
}

export function decodeBase64(base64: string): string {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i)
  }
  return new TextDecoder('utf-8').decode(bytes)
}
