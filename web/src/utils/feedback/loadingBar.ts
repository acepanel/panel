import { create } from 'zustand'

/** 顶部加载条状态，由 LoadingBar 组件渲染 */
export const useLoadingBar = create(() => ({ round: 0, active: false }))

export const loadingBar = {
  start: () => useLoadingBar.setState(({ round }) => ({ round: round + 1, active: true })),
  finish: () => useLoadingBar.setState({ active: false }),
}
