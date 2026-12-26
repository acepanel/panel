import { Form, Switch } from 'antd'

import { $gettext } from '@/utils/gettext'

/** 代理与访客共用的传输选项，放在两列栅格里 */
export default function EncryptionFields() {
  return (
    <>
      <Form.Item
        name={['transport', 'use_encryption']}
        label={$gettext('Encryption (transport.useEncryption)')}
      >
        <Switch />
      </Form.Item>
      <Form.Item
        name={['transport', 'use_compression']}
        label={$gettext('Compression (transport.useCompression)')}
      >
        <Switch />
      </Form.Item>
    </>
  )
}
