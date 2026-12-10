import type { Ref } from 'vue'
import { useGettext } from 'vue3-gettext'

interface BulkDeleteOptions<K> {
  // 实际要删除的键，默认是全部勾选项
  keys?: () => K[]
  message?: string
}

/**
 * 批量删除表格勾选的行，返回供删除按钮调用的处理函数
 * 部分失败时其余的已经删掉，照常清空勾选并刷新；全部成功才提示，失败的错误由全局拦截器提示
 */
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
