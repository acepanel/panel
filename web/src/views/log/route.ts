import { FileTextOutlined } from '@ant-design/icons'

import type { RouteModule } from '@/types/router'

export default {
  name: 'log',
  menu: { icon: FileTextOutlined, group: 'observe', order: 35 },
  pages: [{ path: '/log', title: 'Logs', component: () => import('./IndexView') }],
} satisfies RouteModule
