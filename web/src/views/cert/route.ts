import { FileProtectOutlined } from '@ant-design/icons'

import type { RouteModule } from '@/types/router'

export default {
  name: 'cert',
  menu: { icon: FileProtectOutlined, group: 'service', order: 10 },
  pages: [{ path: '/cert', title: 'Certificate', component: () => import('./IndexView') }],
} satisfies RouteModule
