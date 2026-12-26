import { LineChartOutlined } from '@ant-design/icons'

import type { RouteModule } from '@/types/router'

export default {
  name: 'monitor',
  menu: { icon: LineChartOutlined, group: 'observe', order: 30 },
  pages: [{ path: '/monitor', title: 'Monitoring', component: () => import('./IndexView') }],
} satisfies RouteModule
