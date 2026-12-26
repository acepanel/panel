import { BlockOutlined, BorderOutlined, CloseOutlined, MinusOutlined } from '@ant-design/icons'
import { useSize, useTimeout } from 'ahooks'
import { Button } from 'antd'
import clsx from 'clsx'
import { memo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import AppButton from '@/components/system/AppButton'
import { usePx } from '@/design/scale'
import { useResponsive } from '@/hooks/useResponsive'
import { useWindowStack } from '@/hooks/useWindowStack'
import { $gettext } from '@/utils/gettext'

import { fitRect, resizeRect, type Edge, type Rect } from './windowGeometry'

interface DraggableWindowProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  minimized: boolean
  onMinimizedChange: (minimized: boolean) => void
  title: string
  /** 停靠按钮的图标 */
  icon: ReactNode
  minWidth: number
  minHeight: number
  defaultWidth: number
  defaultHeight: number
  minimizeOnOverlay?: boolean
  /** 返回 false 取消关闭 */
  beforeClose?: () => boolean | Promise<boolean>
  children: ReactNode
}

// 与 duration-200 一致
const CLOSE_DURATION = 200
const transition =
  'transition-[opacity,scale,display] transition-discrete duration-200 starting:opacity-0'

const handles: Record<Edge, string> = {
  n: 'inset-x-2 -top-0.75 h-1.5 cursor-ns-resize',
  s: 'inset-x-2 -bottom-0.75 h-1.5 cursor-ns-resize',
  e: 'inset-y-2 -right-0.75 w-1.5 cursor-ew-resize',
  w: 'inset-y-2 -left-0.75 w-1.5 cursor-ew-resize',
  ne: '-top-0.75 -right-0.75 size-3 cursor-nesw-resize',
  nw: '-top-0.75 -left-0.75 size-3 cursor-nwse-resize',
  se: '-right-0.75 -bottom-0.75 size-3 cursor-nwse-resize',
  sw: '-bottom-0.75 -left-0.75 size-3 cursor-nesw-resize',
}
const edges = Object.keys(handles) as Edge[]

const toStyle = ({ left, top, width, height }: Rect) => ({
  left: `${left}px`,
  top: `${top}px`,
  width: `${width}px`,
  height: `${height}px`,
})

/** 关闭动画期间停在最后的内容 */
const Frozen = memo(
  function Frozen({ children }: { open: boolean; children: ReactNode }) {
    return children
  },
  (_, { open }) => !open,
)

function WindowFrame({
  open,
  onOpenChange,
  minimized,
  onMinimizedChange,
  title,
  icon,
  minWidth,
  minHeight,
  defaultWidth,
  defaultHeight,
  minimizeOnOverlay = true,
  beforeClose,
  children,
}: DraggableWindowProps) {
  const { zIndex, dock } = useWindowStack(open, minimized)
  const { isMobile } = useResponsive()
  const px = usePx()
  const viewport = useSize(document.documentElement)!
  const frameRef = useRef<HTMLDivElement>(null)
  const [maximized, setMaximized] = useState(false)
  // 手动拖动或缩放后才有，否则居中
  const [placed, setPlaced] = useState<Rect>()
  const [wasMobile, setWasMobile] = useState(isMobile)
  if (isMobile !== wasMobile) {
    setWasMobile(isMobile)
    setPlaced(undefined)
  }

  const visible = open && !minimized
  const locked = maximized || isMobile
  const rect = fitRect(
    placed ?? {
      left: (viewport.width - px(defaultWidth)) / 2,
      top: (viewport.height - px(defaultHeight)) / 2,
      width: px(defaultWidth),
      height: px(defaultHeight),
    },
    viewport,
  )

  // 过程中直接写样式，松开后才提交
  const track = (e: PointerEvent<HTMLElement>, compute: (dx: number, dy: number) => Rect) => {
    if (e.button !== 0) return
    const { currentTarget: handle, clientX, clientY } = e
    let latest: Rect | undefined
    const onMove = (move: globalThis.PointerEvent) => {
      latest = compute(move.clientX - clientX, move.clientY - clientY)
      Object.assign(frameRef.current!.style, toStyle(latest))
    }
    const onEnd = () => {
      handle.removeEventListener('pointermove', onMove)
      if (latest) setPlaced(latest)
    }
    handle.setPointerCapture(e.pointerId)
    handle.addEventListener('pointermove', onMove)
    handle.addEventListener('lostpointercapture', onEnd, { once: true })
  }

  const move = (e: PointerEvent<HTMLElement>) =>
    track(e, (dx, dy) => fitRect({ ...rect, left: rect.left + dx, top: rect.top + dy }, viewport))

  const resize = (e: PointerEvent<HTMLElement>, edge: Edge) =>
    track(e, (dx, dy) =>
      resizeRect(rect, edge, dx, dy, { width: px(minWidth), height: px(minHeight) }, viewport),
    )

  const close = async () => {
    if (beforeClose && !(await beforeClose())) return
    onOpenChange(false)
  }

  return (
    <>
      {createPortal(
        <>
          <div
            className={clsx(
              'fixed inset-0 bg-overlay',
              transition,
              !visible && 'pointer-events-none hidden opacity-0',
            )}
            style={{ zIndex: zIndex - 1 }}
            onClick={() => minimizeOnOverlay && onMinimizedChange(true)}
          />
          <div
            ref={frameRef}
            role="dialog"
            aria-label={title}
            className={clsx(
              'fixed flex flex-col bg-bg-elevated starting:scale-95',
              transition,
              !visible && 'pointer-events-none hidden scale-95 opacity-0',
              locked ? 'inset-0' : 'rounded-lg shadow-md',
            )}
            style={{ zIndex, ...(!locked && toStyle(rect)) }}
          >
            <Frozen open={open}>
              <div
                className={clsx(
                  'flex h-10 shrink-0 touch-none items-center border-b border-border-default pr-1 pl-4 select-none',
                  !locked && 'cursor-move',
                )}
                onPointerDown={locked ? undefined : move}
                onDoubleClick={() => !isMobile && setMaximized(!maximized)}
              >
                <span className="flex-1 truncate font-semibold">{title}</span>
                <div
                  onPointerDown={(e) => e.stopPropagation()}
                  onDoubleClick={(e) => e.stopPropagation()}
                >
                  <Button
                    type="text"
                    icon={<MinusOutlined />}
                    title={$gettext('Minimize')}
                    onClick={() => onMinimizedChange(true)}
                  />
                  {!isMobile && (
                    <Button
                      type="text"
                      icon={maximized ? <BlockOutlined /> : <BorderOutlined />}
                      title={maximized ? $gettext('Restore') : $gettext('Maximize')}
                      onClick={() => setMaximized(!maximized)}
                    />
                  )}
                  <AppButton
                    type="text"
                    icon={<CloseOutlined />}
                    title={$gettext('Close')}
                    onClick={close}
                  />
                </div>
              </div>
              <div
                className={clsx(
                  'flex min-h-0 flex-1 flex-col overflow-hidden',
                  !locked && 'rounded-b-lg',
                )}
              >
                {children}
              </div>
              {!locked &&
                edges.map((edge) => (
                  <div
                    key={edge}
                    className={clsx('absolute touch-none select-none', handles[edge])}
                    onPointerDown={(e) => resize(e, edge)}
                  />
                ))}
            </Frozen>
          </div>
        </>,
        document.body,
      )}
      {createPortal(
        <Button
          icon={icon}
          className={clsx(
            'max-w-full shadow-md transition-discrete starting:translate-y-5 starting:opacity-0',
            !(open && minimized) && 'pointer-events-none hidden translate-y-5 opacity-0',
          )}
          classNames={{ content: 'truncate' }}
          title={title}
          onClick={() => onMinimizedChange(false)}
        >
          {/* 手机上只显示图标，不挡底部操作 */}
          {!isMobile && title}
        </Button>,
        dock,
      )}
    </>
  )
}

/** 最小化只隐藏，关闭后才卸载内容 */
export default function DraggableWindow(props: DraggableWindowProps) {
  const { open, minimized, onMinimizedChange } = props
  const [mounted, setMounted] = useState(open)
  if (open && !mounted) setMounted(true)

  useTimeout(
    () => {
      setMounted(false)
      if (minimized) onMinimizedChange(false)
    },
    open ? undefined : CLOSE_DURATION,
  )

  return mounted && <WindowFrame {...props} />
}
