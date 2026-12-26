import percona from '@/api/apps/percona'
import MysqlIndex from '@/views/apps/mysql/MysqlIndex'

export default function IndexView() {
  return <MysqlIndex api={percona} name="Percona" slug="percona" />
}
