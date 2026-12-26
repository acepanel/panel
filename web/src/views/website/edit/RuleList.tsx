import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import { Button, Collapse, Empty, Flex } from 'antd'
import { useState, type ReactNode } from 'react'

import SortableList, { DragHandle } from '@/components/common/SortableList'
import type { ListEditor } from '@/hooks/useListEditor'
import { $gettext } from '@/utils/gettext'

interface RuleListProps<T> {
  items: T[]
  editor: ListEditor<T>
  /** 手动展开或收起过的项，没有记录时只有一条才展开 */
  opened: Record<string, boolean>
  onOpenedChange: (opened: Record<string, boolean>) => void
  emptyText: string
  addText: string
  onCreate: () => T
  /** 收起时也显示的一行摘要 */
  summary: (item: T) => ReactNode
  children: (item: T) => ReactNode
}

const reveal = (element: HTMLElement | null) =>
  element?.scrollIntoView({ behavior: 'smooth', block: 'start' })

/** 可折叠、可拖动排序的规则列表 */
export default function RuleList<T extends { _id: string }>({
  items,
  editor,
  opened,
  onOpenedChange,
  emptyText,
  addText,
  onCreate,
  summary,
  children,
}: RuleListProps<T>) {
  const [addedId, setAddedId] = useState<string>()
  const isOpen = (id: string) => opened[id] ?? items.length === 1

  const handleAdd = () => {
    const item = onCreate()
    const current = Object.fromEntries(items.map(({ _id }) => [_id, isOpen(_id)]))
    onOpenedChange({ ...opened, ...current, [item._id]: true })
    setAddedId(item._id)
    editor.add(item)
  }

  return (
    <Flex vertical gap="medium">
      <SortableList items={items} onMove={editor.move}>
        {(item, index) => (
          <Collapse
            ref={item._id === addedId ? reveal : undefined}
            data-rule
            classNames={{ header: 'items-center', title: 'min-w-0' }}
            activeKey={isOpen(item._id) ? [item._id] : []}
            onChange={(keys) => onOpenedChange({ ...opened, [item._id]: keys.length > 0 })}
            items={[
              {
                key: item._id,
                label: (
                  <Flex align="center" gap="small">
                    {items.length > 1 && (
                      <span className="flex" onClick={(e) => e.stopPropagation()}>
                        <DragHandle />
                      </span>
                    )}
                    <span className="text-text-tertiary">#{index + 1}</span>
                    {/* 手机上放不下时换行，露出完整的地址 */}
                    <div className="flex min-w-0 flex-1 items-center gap-x-2 max-md:flex-wrap">
                      {summary(item)}
                    </div>
                  </Flex>
                ),
                extra: (
                  <Button
                    type="text"
                    size="small"
                    danger
                    icon={<DeleteOutlined />}
                    title={$gettext('Remove')}
                    onClick={(e) => {
                      e.stopPropagation()
                      editor.remove(item._id)
                    }}
                  />
                ),
                children: children(item),
              },
            ]}
          />
        )}
      </SortableList>
      {items.length === 0 && <Empty description={emptyText} />}
      <Button type="dashed" block icon={<PlusOutlined />} onClick={handleAdd}>
        {addText}
      </Button>
    </Flex>
  )
}
