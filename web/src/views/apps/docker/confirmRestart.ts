import { confirmAction } from '@/utils/confirm'
import { $gettext } from '@/utils/gettext'

/** 保存前确认，重启会影响运行中的容器 */
export const confirmRestart = () =>
  confirmAction({
    title: $gettext('Save and Restart'),
    content: $gettext(
      'Docker will restart after saving. Running containers will be stopped unless Live Restore is enabled. Continue?',
    ),
    okText: $gettext('Save and Restart'),
  })
