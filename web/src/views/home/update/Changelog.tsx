import { Empty, Flex, Tag } from 'antd'
import clsx from 'clsx'
import { Fragment, type ReactNode } from 'react'

import { formatDateTime } from '@/utils/common'
import { $gettext, $pgettext } from '@/utils/gettext'

export interface Release {
  version: string
  type: string
  description: string
  updated_at: string
}

interface Section {
  /** 标题开头的表情，据此区分类别 */
  icon: string
  title: string
  lines: string[]
}

/** 只解析更新日志用到的 Markdown 子集 */
function parseSections(content: string) {
  const sections: Section[] = []
  for (const raw of content.split('\n')) {
    const line = raw.trim()
    const heading = line.match(/^#{1,6}\s+(\S+)\s*(.*)$/)
    if (heading) {
      sections.push({ icon: heading[1]!, title: heading[2]!, lines: [] })
      continue
    }
    const text = line.replace(/^(\d+\.|[-*])\s+/, '')
    // 旧版本没有内容的小节写作“无”
    if (!text || ['无', '没有', 'None'].includes(text)) continue
    if (!sections.length) sections.push({ icon: '', title: '', lines: [] })
    sections.at(-1)!.lines.push(text)
  }
  return sections
}

const renderInline = (text: string): ReactNode[] =>
  text.split(/(`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)\s]+\))/).map((part, index) => {
    // 奇数项是匹配到的标记
    if (index % 2 === 0) return part
    if (part.startsWith('`')) {
      return (
        <code key={index} className="rounded-sm bg-bg-subtle px-1 font-mono text-xs">
          {part.slice(1, -1)}
        </code>
      )
    }
    if (part.startsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>
    const [, label, href] = part.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/)!
    return (
      <a key={index} href={href} target="_blank" rel="noopener">
        {label}
      </a>
    )
  })

interface ChangelogProps {
  releases: Release[]
  current: string
  latest: string
}

/** 按版本排列的时间线，每类改动前标明类别 */
export default function Changelog({ releases, current, latest }: ChangelogProps) {
  if (!releases.length) return <Empty description={$gettext('No changelog available')} />

  const kinds: Record<string, { color: string; text: string }> = {
    '✨': { color: 'green', text: $pgettext('changelog', 'New') },
    '🚀': { color: 'blue', text: $pgettext('changelog', 'Improved') },
    '🐛': { color: 'orange', text: $pgettext('changelog', 'Fixed') },
  }

  return (
    <ol className="m-0 list-none p-0">
      {releases.map(({ version, type, description, updated_at }) => (
        <li key={version} className="group md:grid md:grid-cols-[8rem_1fr]">
          <Flex className="gap-x-3 gap-y-1 max-md:mb-3 max-md:items-center md:flex-col md:items-end md:pe-6">
            <span className="font-semibold tabular-nums">v{version}</span>
            <span className="text-xs text-text-tertiary tabular-nums">
              {formatDateTime(updated_at, 'YYYY-MM-DD')}
            </span>
            {type === 'beta' && <Tag color="orange">{$gettext('Beta')}</Tag>}
            {version === current ? (
              <Tag>{$gettext('Current Version')}</Tag>
            ) : (
              version === latest && <Tag color="green">{$gettext('Latest')}</Tag>
            )}
          </Flex>
          <div className="relative border-border-default pb-10 group-last:pb-0 md:border-s md:ps-8">
            <span
              className={clsx(
                'absolute -start-1.25 top-2 size-2.5 rounded-full ring-4 ring-bg-elevated max-md:hidden',
                version === latest ? 'bg-brand' : 'bg-border-strong',
              )}
            />
            <div className="grid grid-cols-[max-content_1fr] items-start gap-x-4 gap-y-2 pt-0.5">
              {parseSections(description).flatMap(({ icon, title, lines }, section) => {
                const kind = kinds[icon]
                return lines.map((line, index) => {
                  // 同类的只在第一条标出，各类之间稍微隔开
                  const spacing = clsx(section > 0 && index === 0 && 'mt-2')
                  return (
                    <Fragment key={`${section}-${index}`}>
                      <span className={spacing}>
                        {index === 0 && (kind || title) && (
                          <Tag color={kind?.color}>{kind?.text ?? title}</Tag>
                        )}
                      </span>
                      <span className={clsx('wrap-anywhere', spacing)}>{renderInline(line)}</span>
                    </Fragment>
                  )
                })
              })}
            </div>
          </div>
        </li>
      ))}
    </ol>
  )
}
