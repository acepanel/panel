/** 是否为 JSON 对象或数组 */
export function isJSON(text: string) {
  try {
    const value = JSON.parse(text)
    return typeof value === 'object' && value !== null
  } catch {
    return false
  }
}

/** 只重排空白，长整数不丢精度，不是 JSON 时返回原文 */
export function formatJSON(text: string) {
  if (!isJSON(text)) return text

  const tokens = text.match(/"[^"\\]*(?:\\.[^"\\]*)*"|[{}[\],:]|[^\s"{}[\],:]+/g)!
  let depth = 0
  const newline = () => '\n' + '  '.repeat(depth)

  return tokens
    .map((token, i) => {
      if (token === ':') return ': '
      if (token === ',') return ',' + newline()
      if (token === '{' || token === '[') {
        depth++
        return ['}', ']'].includes(tokens[i + 1]!) ? token : token + newline()
      }
      if (token === '}' || token === ']') {
        depth--
        return ['{', '['].includes(tokens[i - 1]!) ? token : newline() + token
      }
      return token
    })
    .join('')
}
