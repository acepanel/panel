import caddy from '@/api/apps/caddy'
import WebServerIndex from '@/views/apps/nginx/WebServerIndex'

export default function IndexView() {
  return <WebServerIndex api={caddy} name="Caddy" slug="caddy" lang="plaintext" />
}
