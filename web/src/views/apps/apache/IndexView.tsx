import apache from '@/api/apps/apache'
import { $gettext } from '@/utils/gettext'
import WebServerIndex from '@/views/apps/nginx/WebServerIndex'

import ApacheConfigTuneView from './ApacheConfigTuneView'

export default function IndexView() {
  return (
    <WebServerIndex
      api={apache}
      name="Apache"
      slug="apache"
      lang="apache"
      tabs={[
        {
          key: 'config-tune',
          label: $gettext('Parameter Tuning'),
          children: <ApacheConfigTuneView />,
        },
      ]}
    />
  )
}
