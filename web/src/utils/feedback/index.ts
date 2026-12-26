import type { App, ModalFuncProps } from 'antd'

export { loadingBar } from './loadingBar'

type Feedback = ReturnType<typeof App.useApp>

export let message: Feedback['message']
export let modal: Feedback['modal']
export let notification: Feedback['notification']

/** 缺省宽度是固定像素，改为随宽屏放大 */
const withWidth = (modal: Feedback['modal']) =>
  Object.fromEntries(
    Object.entries(modal).map(([type, open]) => [
      type,
      (config: ModalFuncProps) => open({ width: '26rem', ...config }),
    ]),
  ) as Feedback['modal']

/** 由 AppProvider 注入，使组件外也能弹出提示 */
export function bindFeedback(feedback: Feedback) {
  message = feedback.message
  modal = withWidth(feedback.modal)
  notification = feedback.notification
}
