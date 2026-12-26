import { SafetyCertificateOutlined } from '@ant-design/icons'

import type { RouteModule } from '@/types/router'

export default {
  name: 'safe',
  menu: { icon: SafetyCertificateOutlined, group: 'observe', order: 40 },
  pages: [
    { path: '/safe', title: 'Security', component: () => import('@/views/firewall/IndexView') },
  ],
} satisfies RouteModule
