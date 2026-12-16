import type { Ref } from 'vue'
import { useGettext } from 'vue3-gettext'

interface BulkDeleteOptions<K> {
  // 实际要删除的键，默认是全部勾选项
  keys?: () => K[]
  message?: string
}

/** 批量删除勾选行，部分失败时仍清空勾选并刷新 */
export function useBulkDelete<K>(
  selected: Ref<K[]>,
  remove: (key: K) => PromiseLike<unknown>,
  refresh: () => void,
  options: BulkDeleteOptions<K> = {},
) {
  const { $gettext } = useGettext()

  return async () => {
    const keys = options.keys?.() ?? selected.value
    const results = await Promise.allSettled(keys.map((key) => remove(key)))
    selected.value = []
    refresh()
    if (results.every((result) => result.status === 'fulfilled')) {
      window.$message.success(options.message ?? $gettext('Deleted successfully'))
    }
  }
}
