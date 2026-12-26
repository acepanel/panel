import { GlobalOutlined } from '@ant-design/icons'

import type { RouteModule } from '@/types/router'

export default {
  name: 'website',
  menu: { icon: GlobalOutlined, group: 'service', order: 3 },
  pages: [{ path: '/website', title: 'Website', component: () => import('./IndexView') }],
} satisfies RouteModule
