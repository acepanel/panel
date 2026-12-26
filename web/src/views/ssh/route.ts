import { CodeOutlined } from '@ant-design/icons'

import type { RouteModule } from '@/types/router'

export default {
  name: 'ssh',
  menu: { icon: CodeOutlined, group: 'system', order: 70 },
  pages: [
    { path: '/ssh', title: 'Terminal', component: () => import('./IndexView'), keepAlive: true },
  ],
} satisfies RouteModule
