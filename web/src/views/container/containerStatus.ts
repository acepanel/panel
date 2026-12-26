import type { BadgeProps } from 'antd'

import { $gettext } from '@/utils/gettext'

interface StatusDetail {
  /** 已停止容器的退出码 */
  exitCode?: number
  unhealthy?: boolean
}

/** 容器状态的颜色与文字 */
export function containerStatus(
  state?: string,
  { exitCode = 0, unhealthy }: StatusDetail = {},
): Pick<BadgeProps, 'status' | 'text'> {
  switch (state) {
    case 'running':
      return { status: unhealthy ? 'warning' : 'success', text: $gettext('Running') }
    case 'restarting':
      return { status: 'warning', text: $gettext('Restarting...') }
    case 'paused':
      return { status: 'default', text: $gettext('Paused') }
    default:
      // 143 是正常停止时 SIGTERM 的退出码
      return {
        status: [0, 143].includes(exitCode) ? 'default' : 'error',
        text: $gettext('Stopped'),
      }
  }
}
