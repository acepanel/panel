import type { Ref } from 'vue'

// 低于 Naive 弹出层的起始层级 2000
const BASE_Z = 1900

const opened = ref<symbol[]>([])

export const hasOpenWindow = computed(() => opened.value.length > 0)

const dock = document.createElement('div')
Object.assign(dock.style, {
  position: 'fixed',
  right: '16px',
  bottom: '16px',
  zIndex: String(BASE_Z + 99),
  display: 'flex',
  flexDirection: 'row-reverse',
  flexWrap: 'wrap',
  maxWidth: 'calc(100vw - 32px)',
  gap: '8px',
})
document.body.appendChild(dock)

export function useWindowStack(open: Ref<boolean>) {
  const id = Symbol()
  const leave = () => (opened.value = opened.value.filter((item) => item !== id))

  watch(
    open,
    (value) => {
      leave()
      if (value) opened.value.push(id)
    },
    { immediate: true },
  )
  onBeforeUnmount(leave)

  const zIndex = computed(() => BASE_Z + 2 * Math.max(0, opened.value.indexOf(id)) + 1)

  return { zIndex, dock }
}
