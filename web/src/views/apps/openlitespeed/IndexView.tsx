import openlitespeed from '@/api/apps/openlitespeed'
import { $gettext } from '@/utils/gettext'
import WebServerIndex from '@/views/apps/nginx/WebServerIndex'

import PHPView from './PHPView'
import RealIPView from './RealIPView'

export default function IndexView() {
  return (
    <WebServerIndex
      api={openlitespeed}
      name="OpenLiteSpeed"
      slug="openlitespeed"
      lang="plaintext"
      tabs={[
        { key: 'php', label: $gettext('PHP Protocol'), children: <PHPView /> },
        { key: 'realip', label: $gettext('Real IP'), children: <RealIPView /> },
      ]}
    />
  )
}
