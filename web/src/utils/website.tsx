import { message, modal } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'

/** 网站创建后的提示，部分步骤失败时列出原因 */
export function notifyWebsiteCreated(name: string, warnings?: string[]) {
  if (!warnings?.length) {
    message.success($gettext('Website %{ name } created successfully', { name }))
    return
  }
  modal.warning({
    title: $gettext('Website %{ name } created, but some steps failed', { name }),
    content: <div className="whitespace-pre-line">{warnings.join('\n')}</div>,
    mask: { closable: false },
  })
}
