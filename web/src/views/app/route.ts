import { AppstoreOutlined } from '@ant-design/icons'

import type { RouteModule } from '@/types/router'

export default {
  name: 'app',
  menu: { icon: AppstoreOutlined, group: 'service', order: 1 },
  pages: [{ path: '/app', title: 'Apps', component: () => import('./IndexView') }],
} satisfies RouteModule
