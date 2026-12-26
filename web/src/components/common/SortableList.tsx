import { DragDropProvider, type DragEndEvent } from '@dnd-kit/react'
import { isSortable, useSortable } from '@dnd-kit/react/sortable'
import type { ComponentProps, ReactNode } from 'react'

import { HandleContext } from './DragHandle'

export { DragHandle } from './DragHandle'

interface ItemProps {
  id: string
  index: number
  disabled?: boolean
  children: ReactNode
}

function SortableItem({ id, index, disabled, children }: ItemProps) {
  const { ref, handleRef } = useSortable({ id, index, disabled })
  return (
    <div ref={ref}>
      <HandleContext value={handleRef}>{children}</HandleContext>
    </div>
  )
}

// 缺省离边缘 20% 就滚动，threshold 只有滚动插件识别
const withNarrowScrollZone: ComponentProps<typeof DragDropProvider>['plugins'] = (plugins) =>
  plugins.map((plugin) => ('plugin' in plugin ? plugin : { plugin, options: { threshold: 0.05 } }))

interface SortableListProps<T> {
  items: T[]
  onMove: (from: number, to: number) => void
  disabled?: boolean
  children: (item: T, index: number) => ReactNode
}

export default function SortableList<T extends { _id: string }>({
  items,
  onMove,
  disabled,
  children,
}: SortableListProps<T>) {
  const handleDragEnd = ({ operation, canceled }: DragEndEvent) => {
    const { source } = operation
    if (canceled || !isSortable(source) || source.initialIndex === source.index) return
    onMove(source.initialIndex, source.index)
  }

  return (
    <DragDropProvider plugins={withNarrowScrollZone} onDragEnd={handleDragEnd}>
      {items.map((item, index) => (
        <SortableItem key={item._id} id={item._id} index={index} disabled={disabled}>
          {children(item, index)}
        </SortableItem>
      ))}
    </DragDropProvider>
  )
}
