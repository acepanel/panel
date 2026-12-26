import { useMemoizedFn } from 'ahooks'
import { useRef, type TouchEvent } from 'react'

// 比系统的长按稍晚，会触发 contextmenu 的浏览器先取消计时
const DELAY = 600
const MOVE_TOLERANCE = 10

interface Press {
  target: Element
  x: number
  y: number
}

/** 触屏长按，补上 iOS 没有的 contextmenu */
export function useLongPress(onLongPress: (press: Press) => void) {
  const handler = useMemoizedFn(onLongPress)
  const timer = useRef(0)
  const press = useRef<Press>(undefined)
  const fired = useRef(false)

  const cancel = () => clearTimeout(timer.current)

  return {
    cancel,
    listeners: {
      onTouchStart: ({ target, touches }: TouchEvent) => {
        cancel()
        fired.current = false
        press.current = undefined
        // 输入框里长按是选字
        if (touches.length > 1 || (target as Element).closest('input')) return
        const { clientX: x, clientY: y } = touches[0]!
        press.current = { target: target as Element, x, y }
        timer.current = window.setTimeout(() => {
          fired.current = true
          handler(press.current!)
        }, DELAY)
      },
      onTouchMove: ({ touches }: TouchEvent) => {
        if (!press.current) return
        const { clientX, clientY } = touches[0]!
        const { x, y } = press.current
        if (Math.hypot(clientX - x, clientY - y) > MOVE_TOLERANCE) cancel()
      },
      onTouchEnd: (event: TouchEvent) => {
        cancel()
        // 不再产生点击，否则会打开文件并收起菜单
        if (fired.current) event.preventDefault()
      },
      onTouchCancel: cancel,
    },
  }
}
