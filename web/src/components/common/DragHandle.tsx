import { HolderOutlined } from '@ant-design/icons'
import { createContext, useContext, type Ref } from 'react'

export const HandleContext = createContext<Ref<HTMLElement>>(null)

/** 拖动手柄，放在 SortableList 的列表项内 */
export function DragHandle() {
  return (
    <span
      ref={useContext(HandleContext)}
      className="inline-flex cursor-grab touch-none items-center justify-center text-text-tertiary pointer-coarse:size-8"
    >
      <HolderOutlined />
    </span>
  )
}
