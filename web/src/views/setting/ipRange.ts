const groups = (part = '') => (part ? part.split(':') : [])

/** IPv4 按映射到 IPv6 后的数值计算 */
const toBits = (ip: string) => {
  if (!ip.includes(':')) {
    return ip.split('.').reduce((bits, part) => bits * 256n + BigInt(part), 0xffffn)
  }
  // 借 URL 规整写法，内嵌的 IPv4 一并转成十六进制
  const [left, right] = new URL(`http://[${ip}]`).hostname.slice(1, -1).split('::')
  const head = groups(left)
  const tail = groups(right)
  const zeros = Array<string>(8 - head.length - tail.length).fill('0')
  return [...head, ...zeros, ...tail].reduce(
    (bits, part) => bits * 65536n + BigInt(`0x${part}`),
    0n,
  )
}

/** ip 是否属于 range（IP 或 CIDR），写法有误时为 false */
export function inRange(ip: string, range: string) {
  const [base = '', prefix] = range.split('/')
  const length = base.includes(':') ? 128 : 32
  try {
    const shift = BigInt(prefix === undefined ? 0 : length - Number(prefix))
    return toBits(ip) >> shift === toBits(base) >> shift
  } catch {
    return false
  }
}
