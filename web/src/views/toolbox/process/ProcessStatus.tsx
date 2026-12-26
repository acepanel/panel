import { Badge } from 'antd'

import { $gettext } from '@/utils/gettext'

export default function ProcessStatus({ status }: { status: string }) {
  const texts: Record<string, string> = {
    running: $gettext('Running'),
    blocked: $gettext('Blocked'),
    sleep: $gettext('Sleeping'),
    stop: $gettext('Stopped'),
    idle: $gettext('Idle'),
    zombie: $gettext('Zombie'),
    wait: $gettext('Waiting'),
    lock: $gettext('Locked'),
  }
  const tone = status === 'running' ? 'success' : status === 'zombie' ? 'error' : 'default'
  return <Badge status={tone} text={texts[status] ?? status} />
}
