import { FolderOpenOutlined } from '@ant-design/icons'

import type { RouteModule } from '@/types/router'

export default {
  name: 'file',
  menu: { icon: FolderOpenOutlined, order: 50 },
  pages: [{ path: '/file', title: 'Files', component: () => import('./IndexView') }],
} satisfies RouteModule
