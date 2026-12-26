import redis from '@/api/apps/redis'

import RedisIndex from './RedisIndex'

export default function IndexView() {
  return <RedisIndex api={redis} name="Redis" service="redis" />
}
