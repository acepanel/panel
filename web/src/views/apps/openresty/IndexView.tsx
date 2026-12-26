import openresty from '@/api/apps/openresty'
import NginxIndex from '@/views/apps/nginx/NginxIndex'

export default function IndexView() {
  return <NginxIndex api={openresty} name="OpenResty" slug="openresty" />
}
