import valkey from '@/api/apps/valkey'
import RedisIndex from '@/views/apps/redis/RedisIndex'

export default function IndexView() {
  return <RedisIndex api={valkey} name="Valkey" service="valkey" />
}
