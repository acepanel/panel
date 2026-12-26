import mariadb from '@/api/apps/mariadb'
import MysqlIndex from '@/views/apps/mysql/MysqlIndex'

export default function IndexView() {
  return <MysqlIndex api={mariadb} name="MariaDB" slug="mariadb" />
}
