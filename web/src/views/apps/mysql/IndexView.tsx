import mysql from '@/api/apps/mysql'

import MysqlIndex from './MysqlIndex'

export default function IndexView() {
  return <MysqlIndex api={mysql} name="MySQL" slug="mysql" />
}
