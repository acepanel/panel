import { useQuery } from '@tanstack/react-query'
import { Dropdown, Tooltip } from 'antd'

import pgadmin from '@/api/apps/pgadmin'
import phpmyadmin from '@/api/apps/phpmyadmin'
import app from '@/api/panel/app'
import LocalIcon from '@/components/custom/LocalIcon'
import AppButton from '@/components/system/AppButton'
import { useAsyncPending } from '@/hooks/useAsyncPending'
import { $gettext } from '@/utils/gettext'
import { localUrl } from '@/utils/navigation'

const useInstalled = (slug: string) => {
  const { data } = useQuery({
    queryKey: ['app', 'isInstalled', slug],
    queryFn: () => app.isInstalled(slug),
  })
  return data
}

interface PhpMyAdminButtonProps {
  /** MySQL 服务器，多于一个时下拉选择 */
  servers: any[]
}

/** 免密打开 phpMyAdmin，未安装时不显示 */
export function PhpMyAdminButton({ servers }: PhpMyAdminButtonProps) {
  const installed = useInstalled('phpmyadmin')
  const [pending, run] = useAsyncPending()
  if (!installed) return null

  const handleOpen = async (serverId: number) => {
    const data = await phpmyadmin.login(serverId)
    window.open(localUrl(data, `${data.path}/`))
  }

  const icon = <LocalIcon type="app" name="phpmyadmin" size={16} />
  const unavailable = $gettext('phpMyAdmin automatic login is unavailable for TLS connections.')
  if (servers.length === 1) {
    return (
      <Tooltip title={servers[0].tls && unavailable}>
        <span>
          <AppButton
            icon={icon}
            disabled={servers[0].tls}
            onClick={() => handleOpen(servers[0].id)}
          >
            phpMyAdmin
          </AppButton>
        </span>
      </Tooltip>
    )
  }
  return (
    <Dropdown
      trigger={['click']}
      menu={{
        items: servers.map((server) => ({
          key: server.id,
          label: server.tls ? `${server.name} — ${unavailable}` : server.name,
          disabled: server.tls,
        })),
        onClick: ({ key }) => run(() => handleOpen(Number(key))),
      }}
    >
      <AppButton icon={icon} loading={pending}>
        phpMyAdmin
      </AppButton>
    </Dropdown>
  )
}

/** 免密打开 pgAdmin，未安装时不显示 */
export function PgAdminButton({ hasTLS = false }: { hasTLS?: boolean }) {
  const installed = useInstalled('pgadmin')
  if (!installed) return null

  return (
    <Tooltip title={hasTLS && $gettext('Configure TLS connections separately in pgAdmin.')}>
      <AppButton
        icon={<LocalIcon type="app" name="pgadmin" size={16} />}
        onClick={async () => window.open(localUrl(await pgadmin.login()))}
      >
        pgAdmin
      </AppButton>
    </Tooltip>
  )
}
