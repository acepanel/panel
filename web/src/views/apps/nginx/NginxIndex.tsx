import type nginx from '@/api/apps/nginx'
import { $gettext } from '@/utils/gettext'

import NginxConfigTuneView from './NginxConfigTuneView'
import NginxStreamView from './NginxStreamView'
import WebServerIndex from './WebServerIndex'

interface NginxIndexProps {
  api: typeof nginx
  name: string
  slug: string
}

export default function NginxIndex({ api, name, slug }: NginxIndexProps) {
  return (
    <WebServerIndex
      api={api}
      name={name}
      slug={slug}
      service="nginx"
      lang="nginx"
      tabs={[
        {
          key: 'config-tune',
          label: $gettext('Parameter Tuning'),
          children: <NginxConfigTuneView api={api} slug={slug} />,
        },
        {
          key: 'stream',
          label: $gettext('Stream'),
          children: <NginxStreamView api={api} slug={slug} />,
        },
      ]}
    />
  )
}
