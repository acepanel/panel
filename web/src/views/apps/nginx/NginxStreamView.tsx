import type nginx from '@/api/apps/nginx'
import SubTabs from '@/components/system/SubTabs'
import { $gettext } from '@/utils/gettext'

import StreamList from './StreamList'
import StreamServerForm from './StreamServerForm'
import StreamUpstreamForm from './StreamUpstreamForm'

interface NginxStreamViewProps {
  api: typeof nginx
  slug: string
}

export default function NginxStreamView(props: NginxStreamViewProps) {
  return (
    <SubTabs
      items={[
        { key: 'server', label: $gettext('Server'), children: <ServerList {...props} /> },
        { key: 'upstream', label: $gettext('Upstream'), children: <UpstreamList {...props} /> },
      ]}
    />
  )
}

function ServerList({ api, slug }: NginxStreamViewProps) {
  return (
    <StreamList
      queryKey={[slug, 'listServers']}
      fetch={api.stream.listServers}
      remove={api.stream.deleteServer}
      columns={[
        {
          title: $gettext('Listen'),
          key: 'listen',
          dataIndex: 'listen',
          minWidth: 140,
          resizable: true,
          ellipsis: true,
        },
        {
          title: $gettext('Protocol'),
          key: 'protocol',
          width: 110,
          render: (_, row) => (row.udp ? 'UDP' : 'TCP'),
        },
        {
          title: $gettext('Proxy Pass'),
          key: 'proxy_pass',
          dataIndex: 'proxy_pass',
          minWidth: 200,
          resizable: true,
          ellipsis: true,
        },
        {
          title: 'SSL',
          key: 'ssl',
          width: 80,
          render: (_, row) => (row.ssl ? $gettext('Yes') : $gettext('No')),
        },
      ]}
      addText={$gettext('Add Server')}
      emptyText={$gettext('No servers added yet')}
      createTitle={$gettext('Add Stream Server')}
      editTitle={$gettext('Edit Stream Server')}
      renderForm={(server, onClose) => (
        <StreamServerForm api={api} slug={slug} server={server} onClose={onClose} />
      )}
    />
  )
}

function UpstreamList({ api, slug }: NginxStreamViewProps) {
  return (
    <StreamList
      queryKey={[slug, 'listUpstreams']}
      fetch={api.stream.listUpstreams}
      remove={api.stream.deleteUpstream}
      columns={[
        {
          title: $gettext('Algorithm'),
          key: 'algo',
          minWidth: 120,
          resizable: true,
          ellipsis: true,
          render: (_, row) => row.algo || $gettext('Round Robin'),
        },
        {
          title: $gettext('Servers'),
          key: 'servers',
          minWidth: 240,
          resizable: true,
          ellipsis: true,
          render: (_, row) => Object.keys(row.servers ?? {}).join(', '),
        },
      ]}
      addText={$gettext('Add Upstream')}
      emptyText={$gettext('No upstreams configured')}
      createTitle={$gettext('Add Stream Upstream')}
      editTitle={$gettext('Edit Stream Upstream')}
      renderForm={(upstream, onClose) => (
        <StreamUpstreamForm api={api} slug={slug} upstream={upstream} onClose={onClose} />
      )}
    />
  )
}
