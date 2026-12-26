import { queryClient } from '@/utils/query'

export type ItemKind = 'proxies' | 'visitors'

/** 代理、访客的新建和编辑弹窗 */
export interface ItemModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 编辑时传入的列表行 */
  editItem?: any
}

// 空字符串表示未选择，放进可清空选择器的 Form.Item
export const optionalSelectProps = {
  normalize: (value?: string) => value ?? '',
  getValueProps: (value?: string) => ({ value: value || undefined }),
}

/** 代理和访客改动后 frpc 会重启，运行状态一并刷新 */
export const refreshItems = (kind: ItemKind) => {
  void queryClient.invalidateQueries({ queryKey: ['systemctl', 'status', 'frpc'] })
  return queryClient.invalidateQueries({ queryKey: ['frp', kind] })
}
