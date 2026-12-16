import { DateTime } from 'luxon'

import { $gettext } from '@/utils/gettext'

export function formatDateTime(time: any, format = 'yyyy-MM-dd HH:mm:ss'): string {
  const dateTime = time ? DateTime.fromJSDate(new Date(time)) : DateTime.now()
  return dateTime.toFormat(format)
}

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

/** 转为秒级时间戳 */
export function toTimestamp(time: any) {
  return DateTime.fromJSDate(new Date(time)).toSeconds()
}

export function generateRandomString(length: number) {
  const characters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  const charactersLength = characters.length
  let result = ''
  if (!window.crypto || !window.crypto.getRandomValues) {
    for (let i = 0; i < length; i++) {
      const randomIndex = Math.floor(Math.random() * charactersLength)
      result += characters[randomIndex]
    }
    return result
  }
  while (result.length < length) {
    const randomBytes = new Uint8Array(length - result.length)
    window.crypto.getRandomValues(randomBytes)
    for (let i = 0; i < randomBytes.length && result.length < length; i++) {
      // 丢弃超出整倍数范围的值以避免取模偏差
      const maxValue = Math.floor(256 / charactersLength) * charactersLength
      const byteValue = randomBytes[i] ?? 0
      if (byteValue < maxValue) {
        const randomIndex = byteValue % charactersLength
        result += characters[randomIndex] ?? ''
      }
    }
  }
  return result
}

/** 为裸 IPv6 地址加方括号，用于拼接 URL */
export function wrapIPv6(host: string): string {
  return host.includes(':') && !host.startsWith('[') ? `[${host}]` : host
}
