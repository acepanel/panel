import { useCallback, useSyncExternalStore } from 'react'

/** 全站唯一的放大倍数，间距单位对应 4、5、6px，放大后仍是整数 */
const steps = [
  { min: 3000, scale: 1.5 },
  { min: 2200, scale: 1.25 },
]

let scale = 1

/** 切换倍数时关闭过渡，尺寸逐帧变化会使标签栏连续更新，在高刷新率的屏幕上超过 React 的上限而报错 */
function skipTransitions() {
  const { dataset } = document.documentElement
  dataset.scaling = ''
  // 等新尺寸渲染完再恢复
  requestAnimationFrame(() => requestAnimationFrame(() => delete dataset.scaling))
}

function update() {
  // 带鱼屏宽而不高，按 16:9 的部分算
  const width = Math.min(window.innerWidth, (window.screen.height * 16) / 9)
  const next = steps.find(({ min }) => width >= min)?.scale ?? 1
  if (next !== scale) skipTransitions()
  scale = next

  const { style } = document.documentElement
  style.fontSize = `${scale * 100}%`
  // 其余字号换算后都是整数，正文单独取整，与组件库一致
  const [size, lineHeight] = [scaled(14), scaled(22)]
  style.setProperty('--text-base', `${size}px`)
  style.setProperty('--text-base--line-height', `${lineHeight / size}`)
}

/** 按当前倍数换算像素，组件内用 usePx */
export const scaled = (value: number) => Math.round(value * scale)

update()
// 先于各组件的监听执行，重新渲染时 rem 已是新值
window.addEventListener('resize', update)

function subscribe(onChange: () => void) {
  window.addEventListener('resize', onChange)
  return () => window.removeEventListener('resize', onChange)
}

export const useScale = () => useSyncExternalStore(subscribe, () => scale)

/** 按放大倍数换算像素，供只接受数字的属性使用，样式里写 rem 即可。返回的函数在倍数不变时引用稳定 */
export function usePx() {
  const current = useScale()
  return useCallback((value: number) => Math.round(value * current), [current])
}
