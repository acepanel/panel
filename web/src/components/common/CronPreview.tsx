import { $gettext } from '@/utils/gettext'

import { classifyCron, weekdayNames } from './cron'

interface CronPreviewProps {
  cron: string
}

const pad = (value?: number) => String(value).padStart(2, '0')

const describe = (cron: string) => {
  const p = classifyCron(cron)
  const n = String(p.n)
  const m = pad(p.minute)
  const time = `${pad(p.hour)}:${m}`
  const day = String(p.day)

  switch (p.type) {
    case 'reboot':
      return $gettext('Run once after system reboot')
    case 'every-second':
      return $gettext('Run every second')
    case 'every-n-seconds':
      return $gettext('Run every %{n} seconds', { n })
    case 'every-minute':
      return $gettext('Run every minute')
    case 'every-n-minutes':
      return $gettext('Run every %{n} minutes', { n })
    case 'every-n-hours':
      return $gettext('Run every %{n} hours at minute %{m}', { n, m })
    case 'every-n-days':
      return $gettext('Run every %{n} days at %{time}', { n, time })
    case 'every-hour':
      return $gettext('Run hourly at minute %{m}', { m })
    case 'every-day':
      return $gettext('Run daily at %{time}', { time })
    case 'every-week':
      return $gettext('Run weekly on %{weekday} at %{time}', {
        weekday: weekdayNames()[p.weekday!] ?? String(p.weekday),
        time,
      })
    case 'every-month':
      return $gettext('Run monthly on day %{day} at %{time}', { day, time })
    case 'every-year':
      return $gettext('Run yearly on month %{month} day %{day} at %{time}', {
        month: String(p.month),
        day,
        time,
      })
    default:
      return $gettext('Cron expression: %{cron}', { cron })
  }
}

export default function CronPreview({ cron }: CronPreviewProps) {
  return <span>{describe(cron.trim())}</span>
}
