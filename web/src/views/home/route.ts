import { HomeOutlined } from '@ant-design/icons'

import type { RouteModule } from '@/types/router'

export default {
  name: 'home',
  menu: { icon: HomeOutlined, group: 'overview', order: 0 },
  pages: [
    { path: '/', title: 'Home', component: () => import('./IndexView') },
    { path: '/update', title: 'Update', component: () => import('./update/UpdateView') },
  ],
} satisfies RouteModule
