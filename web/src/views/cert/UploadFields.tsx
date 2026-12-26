import { Form, Input, Radio } from 'antd'
import { useState } from 'react'

import PathPicker from '@/components/common/PathPicker'
import FormGrid from '@/components/system/FormGrid'
import { $gettext } from '@/utils/gettext'

const required = [{ required: true }]

/** 导入证书的表单字段，读写所在 Form 的 cert、key、cert_path、key_path、auto_renewal */
export default function UploadFields() {
  const form = Form.useFormInstance()
  const [source, setSource] = useState(() => (form.getFieldValue('cert_path') ? 'path' : 'paste'))

  const handleSource = (value: string) => {
    setSource(value)
    // 只有从路径导入的证书能跟随文件更新
    form.setFieldsValue({ auto_renewal: value === 'path' })
    if (value === 'paste') form.setFieldsValue({ cert_path: '', key_path: '' })
  }

  return (
    <FormGrid columns={2}>
      <Form.Item
        label={$gettext('Import Method')}
        className="col-span-full"
        extra={
          source === 'path' &&
          $gettext(
            'The panel re-reads both files every day and redeploys the certificate to associated websites when the content changes. Turn off Auto Renewal in the list to stop following the files.',
          )
        }
      >
        <Radio.Group
          optionType="button"
          value={source}
          onChange={(e) => handleSource(e.target.value)}
          options={[
            { label: $gettext('Paste Content'), value: 'paste' },
            { label: $gettext('From Path'), value: 'path' },
          ]}
        />
      </Form.Item>
      {source === 'paste' ? (
        <>
          <Form.Item name="cert" label={$gettext('Certificate')} rules={required}>
            <Input.TextArea
              rows={12}
              className="font-mono"
              placeholder={$gettext('Enter the content of the PEM certificate file')}
            />
          </Form.Item>
          <Form.Item name="key" label={$gettext('Private Key')} rules={required}>
            <Input.TextArea
              rows={12}
              className="font-mono"
              placeholder={$gettext('Enter the content of the KEY private key file')}
            />
          </Form.Item>
        </>
      ) : (
        <>
          <Form.Item name="cert_path" label={$gettext('Certificate Path')} rules={required}>
            <PathPicker dir={false} placeholder="/path/to/fullchain.pem" />
          </Form.Item>
          <Form.Item name="key_path" label={$gettext('Private Key Path')} rules={required}>
            <PathPicker dir={false} placeholder="/path/to/private.key" />
          </Form.Item>
        </>
      )}
    </FormGrid>
  )
}
