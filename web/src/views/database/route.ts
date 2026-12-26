import { DatabaseOutlined } from '@ant-design/icons'

import type { RouteModule } from '@/types/router'

export default {
  name: 'database',
  menu: { icon: DatabaseOutlined, group: 'service', order: 5 },
  pages: [{ path: '/database', title: 'Database', component: () => import('./IndexView') }],
} satisfies RouteModule
