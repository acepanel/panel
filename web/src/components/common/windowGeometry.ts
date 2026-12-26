interface Size {
  width: number
  height: number
}

export interface Rect extends Size {
  left: number
  top: number
}

export type Edge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

/** 收进视口，放得下时只移动不缩小 */
export function fitRect(rect: Rect, viewport: Size): Rect {
  const width = Math.min(rect.width, viewport.width)
  const height = Math.min(rect.height, viewport.height)
  return {
    left: Math.max(0, Math.min(viewport.width - width, rect.left)),
    top: Math.max(0, Math.min(viewport.height - height, rect.top)),
    width,
    height,
  }
}

/** 拖动边缘缩放，对边不动 */
export function resizeRect(
  { left, top, width, height }: Rect,
  edge: Edge,
  dx: number,
  dy: number,
  min: Size,
  viewport: Size,
): Rect {
  const right = left + width
  const bottom = top + height
  if (edge.includes('e')) {
    width = Math.min(viewport.width - left, Math.max(min.width, width + dx))
  }
  if (edge.includes('s')) {
    height = Math.min(viewport.height - top, Math.max(min.height, height + dy))
  }
  if (edge.includes('w')) {
    left = Math.max(0, Math.min(right - min.width, left + dx))
    width = right - left
  }
  if (edge.includes('n')) {
    top = Math.max(0, Math.min(bottom - min.height, top + dy))
    height = bottom - top
  }
  return { left, top, width, height }
}
