import { Flex, Form, Select, Switch, Typography } from 'antd'
import { use } from 'react'

import cert from '@/api/panel/cert'
import AppModal from '@/components/system/AppModal'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import { CertContext, type CertOptions } from './certContext'
import { certListKey, isDomainCovered, titleWithDomain } from './certs'
import OptionsGate from './OptionsGate'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 列表行，或刚上传的证书 */
  row: any
}

export default function DeployModal({ open, onOpenChange, row }: Props) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={titleWithDomain($gettext('Deploy Certificate'), row)}
    >
      <OptionsGate>
        <DeployForm row={row} onClose={() => onOpenChange(false)} />
      </OptionsGate>
    </AppModal>
  )
}

/** 全部域名都被证书覆盖的网站 */
const matchWebsites = (websites: CertOptions['websites'], certDomains: string[]) =>
  websites
    .filter(({ domains }) => {
      const names = domains?.filter(Boolean) ?? []
      return (
        names.length > 0 &&
        names.every((domain) => certDomains.some((name) => isDomainCovered(name, domain)))
      )
    })
    .map(({ value }) => value)

function DeployForm({ row, onClose }: { row: any; onClose: () => void }) {
  const { websites } = use(CertContext)
  const [form] = Form.useForm<{ websites: number[]; enable_https: boolean }>()
  // 已关联的网站和域名匹配的网站默认选中
  const preset = [
    ...new Set([...(row.website_ids ?? []), ...matchWebsites(websites, row.domains ?? [])]),
  ]

  const handleDeploy = async () => {
    const values = form.getFieldsValue(true)
    await cert.deploy(row.id, values.websites, values.enable_https)
    void queryClient.invalidateQueries({ queryKey: certListKey })
    message.success($gettext('Deployment successful'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={{ websites: preset, enable_https: true }}>
      <Form.Item
        name="websites"
        label={$gettext('Website')}
        rules={[{ required: true }]}
        extra={preset.length === 0 && $gettext('No matching websites found')}
      >
        <Select
          mode="multiple"
          allowClear
          showSearch={{ optionFilterProp: ['label', 'names'] }}
          options={websites.map(({ domains, ...item }) => ({
            ...item,
            names: domains?.join(', '),
          }))}
          optionRender={({ label, data }) => (
            <Flex align="baseline" gap="small">
              <span>{label}</span>
              <Typography.Text type="secondary" ellipsis className="text-xs">
                {data.names}
              </Typography.Text>
            </Flex>
          )}
        />
      </Form.Item>
      <Form.Item name="enable_https" label={$gettext('Enable HTTPS')}>
        <Switch />
      </Form.Item>
      <ModalFooter okText={$gettext('Deploy')} onOk={handleDeploy} onCancel={onClose} />
    </Form>
  )
}
