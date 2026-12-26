import opensearch from '@/api/apps/opensearch'
import ElasticSearchIndex from '@/views/apps/elasticsearch/ElasticSearchIndex'

export default function IndexView() {
  return <ElasticSearchIndex api={opensearch} name="OpenSearch" service="opensearch" />
}
