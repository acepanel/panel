import { useQuery } from '@tanstack/react-query'
import { Dropdown } from 'antd'

import pgadmin from '@/api/apps/pgadmin'
import phpmyadmin from '@/api/apps/phpmyadmin'
import app from '@/api/panel/app'
import LocalIcon from '@/components/custom/LocalIcon'
import AppButton from '@/components/system/AppButton'
import { useAsyncPending } from '@/hooks/useAsyncPending'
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
  if (servers.length === 1) {
    return (
      <AppButton icon={icon} onClick={() => handleOpen(servers[0].id)}>
        phpMyAdmin
      </AppButton>
    )
  }
  return (
    <Dropdown
      trigger={['click']}
      menu={{
        items: servers.map((server) => ({ key: server.id, label: server.name })),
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
export function PgAdminButton() {
  const installed = useInstalled('pgadmin')
  if (!installed) return null

  return (
    <AppButton
      icon={<LocalIcon type="app" name="pgadmin" size={16} />}
      onClick={async () => window.open(localUrl(await pgadmin.login()))}
    >
      pgAdmin
    </AppButton>
  )
}
