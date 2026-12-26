/** 是否有可见的弹窗或抽屉，页面级快捷键据此让路 */
export function isOverlayOpen() {
  if (document.querySelector('.ant-drawer-open')) return true
  return [...document.querySelectorAll('.ant-modal-wrap')].some((el) => el.checkVisibility())
}
