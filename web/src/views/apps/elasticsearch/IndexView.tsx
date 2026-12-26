import elasticsearch from '@/api/apps/elasticsearch'

import ElasticSearchIndex from './ElasticSearchIndex'

export default function IndexView() {
  return <ElasticSearchIndex api={elasticsearch} name="ElasticSearch" service="elasticsearch" />
}
