import nginx from '@/api/apps/nginx'

import NginxIndex from './NginxIndex'

export default function IndexView() {
  return <NginxIndex api={nginx} name="Nginx" slug="nginx" />
}
