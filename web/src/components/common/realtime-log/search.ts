import type { LogLine } from './LogEngine'

/** 不区分大小写，带捕获组以便用 split 保留关键词 */
export const keywordPattern = (keyword: string) =>
  new RegExp(`(${keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'i')

export function searchLines(lines: LogLine[], keyword: string) {
  if (!keyword) return []
  const pattern = keywordPattern(keyword)
  return lines.filter((line) => pattern.test(line.text))
}
