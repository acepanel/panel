import type { FormProps } from 'naive-ui'

import { useThemeStore } from '@/stores'

type FormLayout = Pick<FormProps, 'labelPlacement' | 'labelWidth' | 'inline'>

/** 手机上标签置顶，inline 仅在传 true 时写入 */
export function useFormLayout(labelWidth: number | 'auto' = 120, inline = false) {
  const themeStore = useThemeStore()

  return computed<FormLayout>(() => {
    const layout: FormLayout = themeStore.isMobile
      ? { labelPlacement: 'top' }
      : { labelPlacement: 'left', labelWidth }
    return inline ? { ...layout, inline: !themeStore.isMobile } : layout
  })
}
