import { ToolOutlined } from '@ant-design/icons'

import type { RouteModule } from '@/types/router'

export default {
  name: 'toolbox',
  menu: { icon: ToolOutlined, group: 'system', order: 90 },
  pages: [{ path: '/toolbox', title: 'Toolbox', component: () => import('./IndexView') }],
} satisfies RouteModule
