import frp from '@/api/apps/frp'
import { $gettext } from '@/utils/gettext'

import FrpProxyModal from './FrpProxyModal'
import ItemTable from './ItemTable'

const formatLocal = (row: any) =>
  row.plugin?.type
    ? $gettext('Plugin: %{ plugin }', { plugin: row.plugin.type })
    : `${row.local_ip || '127.0.0.1'}:${row.local_port || '-'}`

const formatRemote = (row: any) => {
  if (['tcp', 'udp'].includes(row.type)) return row.remote_port || $gettext('Random')
  return row.subdomain || row.custom_domains?.join(', ') || '-'
}

export default function FrpProxyView() {
  return (
    <ItemTable
      kind="proxies"
      fetch={frp.proxies}
      update={frp.updateProxy}
      remove={frp.deleteProxy}
      columns={[
        {
          title: $gettext('Local'),
          key: 'local',
          minWidth: 180,
          ellipsis: true,
          render: (_, row) => formatLocal(row),
        },
        {
          title: $gettext('Remote'),
          key: 'remote',
          minWidth: 180,
          ellipsis: true,
          render: (_, row) => formatRemote(row),
        },
      ]}
      addText={$gettext('Add Proxy')}
      tip={$gettext(
        'Only proxies created by the panel under the conf.d directory are managed here. Proxies written directly in frpc.toml should be edited in the main configuration.',
      )}
      modal={FrpProxyModal}
    />
  )
}
