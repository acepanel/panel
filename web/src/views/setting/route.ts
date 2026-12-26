import { SettingOutlined } from '@ant-design/icons'

import type { RouteModule } from '@/types/router'

export default {
  name: 'setting',
  menu: { icon: SettingOutlined, group: 'setting', order: 999 },
  pages: [{ path: '/setting', title: 'Setting', component: () => import('./IndexView') }],
} satisfies RouteModule
