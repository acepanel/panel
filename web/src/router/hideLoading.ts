/** 淡出并移除 index.html 里的首屏加载层 */
export function hideLoading() {
  const loading = document.getElementById('loading')
  if (!loading) return
  loading.style.pointerEvents = 'none'
  loading.animate({ opacity: 0 }, { duration: 200, easing: 'ease-out' }).onfinish = () =>
    loading.remove()
}
