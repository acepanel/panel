import frp from '@/api/apps/frp'
import { $gettext } from '@/utils/gettext'

import FrpVisitorModal from './FrpVisitorModal'
import ItemTable from './ItemTable'

export default function FrpVisitorView() {
  return (
    <ItemTable
      kind="visitors"
      fetch={frp.visitors}
      update={frp.updateVisitor}
      remove={frp.deleteVisitor}
      columns={[
        {
          title: $gettext('Target Proxy'),
          key: 'server_name',
          dataIndex: 'server_name',
          minWidth: 180,
          ellipsis: true,
        },
        {
          title: $gettext('Local Listen'),
          key: 'bind',
          minWidth: 180,
          ellipsis: true,
          render: (_, row) => `${row.bind_addr || '127.0.0.1'}:${row.bind_port || '-'}`,
        },
      ]}
      addText={$gettext('Add Visitor')}
      tip={$gettext(
        'Visitors are used to access stcp, sudp and xtcp proxies. They must be configured on the client that initiates the access.',
      )}
      modal={FrpVisitorModal}
    />
  )
}
