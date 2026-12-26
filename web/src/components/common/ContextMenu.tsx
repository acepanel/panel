import { Dropdown, type MenuProps } from 'antd'
import { createPortal } from 'react-dom'

interface ContextMenuPoint {
  x: number
  y: number
  /** 触发按钮的高度，菜单在按钮上方或下方展开 */
  height?: number
}

interface ContextMenuProps {
  /** 视口坐标，null 时关闭 */
  point: ContextMenuPoint | null
  items: MenuProps['items']
  onSelect: (key: string) => void
  onClose: () => void
}

export default function ContextMenu({ point, items, onSelect, onClose }: ContextMenuProps) {
  if (!point) return null
  // 挂到 body，避免祖先的 transform 改变 fixed 的参照
  return createPortal(
    <Dropdown
      key={`${point.x},${point.y}`}
      open
      trigger={['click']}
      placement="bottomLeft"
      menu={{ items, onClick: ({ key }) => onSelect(key) }}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <span
        className="pointer-events-none fixed w-px"
        style={{ left: point.x, top: point.y, height: point.height ?? 1 }}
      />
    </Dropdown>,
    document.body,
  )
}
