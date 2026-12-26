import { DockerOutlined } from '@ant-design/icons'

import type { RouteModule } from '@/types/router'

export default {
  name: 'container',
  menu: { icon: DockerOutlined, group: 'service', order: 2 },
  pages: [{ path: '/container', title: 'Container', component: () => import('./IndexView') }],
} satisfies RouteModule
