import { ProjectOutlined } from '@ant-design/icons'

import type { RouteModule } from '@/types/router'

export default {
  name: 'project',
  menu: { icon: ProjectOutlined, group: 'service', order: 4 },
  pages: [{ path: '/project', title: 'Project', component: () => import('./IndexView') }],
} satisfies RouteModule
