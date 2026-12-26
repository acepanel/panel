import { LoadingOutlined } from '@ant-design/icons'
import { useMutation } from '@tanstack/react-query'
import { Input } from 'antd'

interface InlineNameInputProps {
  defaultValue?: string
  placeholder?: string
  /** 成功后由调用方移除输入框，失败则可继续编辑 */
  onSubmit: (name: string) => Promise<unknown>
  onCancel: () => void
}

/** 文件树内的名称输入框，回车或失焦提交，为空或未改则取消 */
export default function InlineNameInput({
  defaultValue = '',
  placeholder,
  onSubmit,
  onCancel,
}: InlineNameInputProps) {
  const { mutate, isPending, variables } = useMutation({ mutationFn: onSubmit })

  const commit = (value: string) => {
    if (isPending) return
    const name = value.trim()
    if (!name || name === defaultValue) onCancel()
    else mutate(name)
  }

  return (
    <Input
      autoFocus
      size="small"
      // 扣除左侧图标的宽度
      className="w-[calc(100%-1.5rem)]"
      defaultValue={defaultValue}
      placeholder={placeholder}
      // 禁用会丢失焦点
      readOnly={isPending}
      suffix={isPending ? <LoadingOutlined /> : <span />}
      onPressEnter={(e) => commit(e.currentTarget.value)}
      // 切到别的窗口、弹出错误框时不提交
      onBlur={({ target: { value }, relatedTarget }) => {
        if (isPending || !document.hasFocus() || relatedTarget?.closest('.ant-modal-wrap')) return
        // 提交过仍在编辑说明没有成功，不再重复提交
        if (value.trim() === variables) onCancel()
        else commit(value)
      }}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        // 不触发文件树的键盘操作
        e.stopPropagation()
        if (e.key === 'Escape') onCancel()
      }}
    />
  )
}
