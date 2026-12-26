import { useQuery } from '@tanstack/react-query'
import { Alert } from 'antd'

import home from '@/api/panel/home'
import { $gettext } from '@/utils/gettext'

interface HealthIssue {
  key: string
  level: 'error' | 'warning'
  message: string
}

/** 面板自身故障的提示条，无故障时不显示 */
export default function HealthBanner() {
  const { data } = useQuery<HealthIssue[]>({
    queryKey: ['home', 'health'],
    queryFn: () => home.health(),
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  })

  const databaseTitles: Record<string, string> = {
    'database:panel': $gettext('Main database write failed, panel may not work properly'),
    'database:stat': $gettext(
      'Website statistics database write failed, statistics may be inaccurate',
    ),
    'database:scan': $gettext(
      'Scan events database write failed, scan awareness may be inaccurate',
    ),
  }

  // error 排在 warning 前
  const issues = [...(data ?? [])].sort((a, b) => a.level.localeCompare(b.level))

  return issues.map(({ key, level, message }) => (
    <Alert
      key={key}
      banner
      type={level}
      title={
        <>
          <div className="font-semibold">
            {databaseTitles[key] ?? $gettext('Panel encountered a fault: %{key}', { key })}
          </div>
          {databaseTitles[key] && (
            <div className="text-xs">
              {$gettext(
                'Try running "acepanel fix" on the server to detect and rebuild the broken database file.',
              )}
            </div>
          )}
          <div className="font-mono text-xs break-all text-text-secondary">{message}</div>
        </>
      }
    />
  ))
}
