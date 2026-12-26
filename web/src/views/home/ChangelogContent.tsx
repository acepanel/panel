import { Typography } from 'antd'
import type { ReactNode } from 'react'

interface Block {
  tag: 'h5' | 'p' | 'ol' | 'ul'
  lines: string[]
}

/** 只解析更新日志用到的 Markdown 子集 */
const parseBlocks = (content: string) => {
  const blocks: Block[] = []
  let list: Block | undefined
  for (const raw of content.split('\n')) {
    const line = raw.trim()
    const item = line.match(/^(\d+\.|[-*])\s+(.*)$/)
    if (item) {
      const tag = /\d/.test(item[1]!) ? 'ol' : 'ul'
      if (list?.tag !== tag) {
        list = { tag, lines: [] }
        blocks.push(list)
      }
      list.lines.push(item[2]!)
      continue
    }
    list = undefined
    if (!line) continue
    const heading = line.match(/^#{1,6}\s+(.*)$/)
    blocks.push(heading ? { tag: 'h5', lines: [heading[1]!] } : { tag: 'p', lines: [line] })
  }
  return blocks
}

const renderInline = (text: string): ReactNode[] =>
  text.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/).map((part, index) => {
    // 奇数项是匹配到的标记
    if (index % 2 === 0) return part
    if (part.startsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>
    if (part.startsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>
    const [, label, href] = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/)!
    return (
      <a key={index} href={href} target="_blank" rel="noopener">
        {label}
      </a>
    )
  })

export default function ChangelogContent({ content }: { content: string }) {
  return (
    <Typography className="*:last:mb-0">
      {parseBlocks(content).map(({ tag: Tag, lines }, index) => (
        <Tag key={index}>
          {Tag === 'ol' || Tag === 'ul'
            ? lines.map((line, i) => <li key={i}>{renderInline(line)}</li>)
            : renderInline(lines[0]!)}
        </Tag>
      ))}
    </Typography>
  )
}
