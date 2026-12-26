import { use } from 'react'

import cert from '@/api/panel/cert'
import { $gettext } from '@/utils/gettext'

import { CertContext } from './certContext'
import { dnsListKey } from './certs'
import CredentialTable from './CredentialTable'
import DnsModal from './DnsModal'

export default function DnsView() {
  const { dnsProviders } = use(CertContext)

  return (
    <CredentialTable
      queryKey={dnsListKey}
      fetch={cert.dns}
      remove={cert.dnsDelete}
      linkField="dns_id"
      nameField="name"
      nameTitle={$gettext('Note Name')}
      columns={[
        {
          title: $gettext('Type'),
          key: 'type',
          width: 150,
          resizable: true,
          render: (_, row) =>
            dnsProviders.find((item) => item.value === row.type)?.label ?? $gettext('Unknown'),
        },
      ]}
      createText={$gettext('Create DNS')}
      modal={DnsModal}
    />
  )
}
