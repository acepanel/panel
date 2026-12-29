import { use } from 'react'

import cert from '@/api/panel/cert'
import { $gettext } from '@/utils/gettext'

import AccountModal from './AccountModal'
import { CertContext } from './certContext'
import { accountListKey } from './certs'
import CredentialTable from './CredentialTable'

export default function AccountView() {
  const { caProviders } = use(CertContext)

  return (
    <CredentialTable
      queryKey={accountListKey}
      fetch={cert.accounts}
      remove={cert.accountDelete}
      linkField="account_id"
      nameField="email"
      nameTitle={$gettext('Email')}
      columns={[
        {
          title: 'CA',
          key: 'ca',
          width: 150,
          resizable: true,
          render: (_, row) => caProviders.find((item) => item.value === row.ca)?.label ?? row.ca,
        },
        {
          title: $gettext('Key Type'),
          key: 'key_type',
          width: 150,
          resizable: true,
          ellipsis: true,
          // 已下线的密钥类型不在选项里，原样显示
          render: (_, row) =>
            caProviders
              .find((ca) => ca.value === row.ca)
              ?.algorithms.find((item) => item.value === row.key_type)?.label ?? row.key_type,
        },
      ]}
      createText={$gettext('Create Account')}
      modal={AccountModal}
    />
  )
}
