import Anser from 'anser'
import type { CSSProperties } from 'react'

interface AnsiSegment {
  text: string
  style?: CSSProperties
}

const NON_CSI_ESCAPE =
  // oxlint-disable-next-line no-control-regex
  /\x1b[\]PX^_][\s\S]*?(?:\x07|\x1b\\|$)|\x1b[\x20-\x2f]+[\x30-\x7e]|\x1b[\x30-\x5a\x5c-\x7e]|\x1b$/g

/** 按终端规则处理回车覆盖、退格和颜色以外的控制序列 */
export function normalizeLine(raw: string) {
  let line = raw.replace(/\r+$/, '')
  line = line.slice(line.lastIndexOf('\r') + 1).replace(NON_CSI_ESCAPE, '')
  if (!line.includes('\b')) return line
  const out: string[] = []
  for (const char of line) {
    if (char === '\b') out.pop()
    else out.push(char)
  }
  return out.join('')
}

const colors: Record<string, string> = {
  'ansi-black': '#3f3f3f',
  'ansi-red': '#f87171',
  'ansi-green': '#00c200',
  'ansi-yellow': '#c7c400',
  'ansi-blue': '#2f80ed',
  'ansi-magenta': '#c930c7',
  'ansi-cyan': '#00c5c7',
  'ansi-white': '#c7c7c7',
  'ansi-bright-black': '#686868',
  'ansi-bright-red': '#ff6e67',
  'ansi-bright-green': '#5ffa68',
  'ansi-bright-yellow': '#fffc67',
  'ansi-bright-blue': '#6871ff',
  'ansi-bright-magenta': '#ff77ff',
  'ansi-bright-cyan': '#60fdff',
  'ansi-bright-white': '#ffffff',
}

// 256 色中的 16 至 255 号，前 16 号由 Anser 映射为名称
function paletteColor(n: number) {
  if (n >= 232) {
    const value = 8 + (n - 232) * 10
    return `rgb(${value}, ${value}, ${value})`
  }
  const level = (x: number) => (x ? 55 + x * 40 : 0)
  const cube = n - 16
  return `rgb(${level(Math.floor(cube / 36))}, ${level(Math.floor(cube / 6) % 6)}, ${level(cube % 6)})`
}

function toColor(name: string | null, truecolor: string | null) {
  if (!name) return undefined
  if (name === 'ansi-truecolor') return `rgb(${truecolor})`
  if (name.startsWith('ansi-palette-')) return paletteColor(Number(name.slice(13)))
  return colors[name]
}

/** 把一行 ANSI 文本拆成带样式的片段 */
export function parseAnsi(line: string): AnsiSegment[] {
  return Anser.ansiToJson(line, { use_classes: true, remove_empty: true }).map((entry) => {
    if (!entry.was_processed) return { text: entry.content }
    const has = new Set(entry.decorations)
    return {
      text: entry.content,
      style: {
        color: toColor(entry.fg, entry.fg_truecolor),
        backgroundColor: toColor(entry.bg, entry.bg_truecolor),
        fontWeight: has.has('bold') ? 'bold' : undefined,
        fontStyle: has.has('italic') ? 'italic' : undefined,
        opacity: has.has('dim') ? 0.6 : undefined,
        textDecoration:
          [has.has('underline') && 'underline', has.has('strikethrough') && 'line-through']
            .filter(Boolean)
            .join(' ') || undefined,
      },
    }
  })
}
