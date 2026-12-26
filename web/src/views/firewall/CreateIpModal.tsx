import { Form, Radio } from 'antd'
import { useState } from 'react'

import firewall from '@/api/panel/firewall'
import ListInput from '@/components/common/ListInput'
import AppModal from '@/components/system/AppModal'
import FormGrid from '@/components/system/FormGrid'
import ModalFooter from '@/components/system/ModalFooter'
import { ipFamily } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'
import { requiredList } from '@/utils/rules'

import {
  createEach,
  directionOptions,
  FailureAlert,
  filledAddresses,
  protocolOptions,
  strategyOptions,
  type CreateFailure,
} from './shared'

interface CreateIpModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export default function CreateIpModal({ open, onOpenChange }: CreateIpModalProps) {
  return (
    <AppModal open={open} onOpenChange={onOpenChange} size="sm" title={$gettext('Create Rule')}>
      <CreateForm onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

const defaultModel = {
  address: [] as string[],
  strategy: 'drop',
  direction: 'in',
  protocol: 'tcp/udp',
}

type Model = typeof defaultModel

function CreateForm({ onClose }: { onClose: () => void }) {
  const [form] = Form.useForm<Model>()
  const [failures, setFailures] = useState<CreateFailure[]>([])

  const handleCreate = async () => {
    const { address, ...values }: Model = form.getFieldsValue(true)
    setFailures([])
    const failed = await createEach(filledAddresses(address), (address) =>
      firewall.createIpRule({ ...values, family: ipFamily(address), address }),
    )
    // 部分失败时仍需刷新已建成的规则
    void queryClient.invalidateQueries({ queryKey: ['firewall', 'ipRules'] })
    if (failed.length === 0) {
      message.success($gettext('Created successfully'))
      onClose()
      return
    }
    // 已建成的移出表单
    form.setFieldValue(
      'address',
      failed.map(({ item }) => item),
    )
    setFailures(failed.map(({ item, reason }) => ({ name: item, reason })))
  }

  return (
    <Form form={form} layout="vertical" initialValues={defaultModel}>
      <Form.Item
        name="address"
        label={$gettext('IP Address')}
        rules={[requiredList()]}
        extra={$gettext('IP or IP range: 172.16.0.1 or 172.16.0.0/16')}
      >
        <ListInput placeholder="172.16.0.0/16" />
      </Form.Item>
      <FormGrid columns={2}>
        <Form.Item name="strategy" label={$gettext('Strategy')}>
          <Radio.Group optionType="button" options={strategyOptions()} />
        </Form.Item>
        <Form.Item name="direction" label={$gettext('Direction')}>
          <Radio.Group optionType="button" options={directionOptions()} />
        </Form.Item>
        <Form.Item name="protocol" label={$gettext('Transport Protocol')}>
          <Radio.Group optionType="button" options={protocolOptions} />
        </Form.Item>
      </FormGrid>
      <FailureAlert failures={failures} />
      <ModalFooter okText={$gettext('Create')} onOk={handleCreate} onCancel={onClose} />
    </Form>
  )
}
