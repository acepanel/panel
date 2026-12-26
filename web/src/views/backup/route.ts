import { CloudSyncOutlined } from '@ant-design/icons'

import type { RouteModule } from '@/types/router'

export default {
  name: 'backup',
  menu: { icon: CloudSyncOutlined, group: 'system', order: 60 },
  pages: [{ path: '/backup', title: 'Backup', component: () => import('./IndexView') }],
} satisfies RouteModule
