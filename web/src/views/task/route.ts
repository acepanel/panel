import { ScheduleOutlined } from '@ant-design/icons'

import type { RouteModule } from '@/types/router'

export default {
  name: 'task',
  menu: { icon: ScheduleOutlined, group: 'system', order: 80 },
  pages: [{ path: '/task', title: 'Task', component: () => import('./IndexView') }],
} satisfies RouteModule
