import { Form, Input, Radio, Tag } from 'antd'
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
  AccessRisk,
  createEach,
  directionOptions,
  FailureAlert,
  filledAddresses,
  familyOptions,
  protocolOptions,
  strategyOptions,
  useAccessRisks,
  type CreateFailure,
  type PortRange,
} from './shared'

interface CreateModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export default function CreateModal({ open, onOpenChange }: CreateModalProps) {
  return (
    <AppModal open={open} onOpenChange={onOpenChange} title={$gettext('Create Rule')}>
      <CreateForm onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

const defaultModel = {
  ports: '',
  strategy: 'accept',
  direction: 'in',
  protocol: 'tcp',
  family: 'ipv4',
  address: [] as string[],
}

type Model = typeof defaultModel

const splitPorts = (text = '') => [
  ...new Set(
    text
      .replace(/\s*-\s*/g, '-')
      .split(/[\s,;，；、]+/)
      .filter(Boolean),
  ),
]

/** 单个端口或范围，写法不对时为空 */
const parsePort = (text: string): PortRange | undefined => {
  const [, first, last = first] = /^(\d+)(?:-(\d+))?$/.exec(text) ?? []
  const start = Number(first)
  const end = Number(last)
  return start >= 1 && start <= end && end <= 65535 ? [start, end] : undefined
}

function CreateForm({ onClose }: { onClose: () => void }) {
  const [form] = Form.useForm<Model>()
  const [failures, setFailures] = useState<CreateFailure[]>([])

  const handleCreate = async () => {
    const { ports, address, family, ...values }: Model = form.getFieldsValue(true)
    const addresses = filledAddresses(address)
    // 每个端口与每个地址各建一条，没有地址表示全部
    const items = splitPorts(ports).flatMap((port) =>
      (addresses.length ? addresses : ['']).map((address) => ({ port, address })),
    )
    setFailures([])
    const failed = await createEach(items, ({ port, address }) => {
      const [port_start, port_end] = parsePort(port)!
      return firewall.createRule({
        ...values,
        family: address ? ipFamily(address) : family,
        port_start,
        port_end,
        address,
      })
    })
    // 部分失败时仍需刷新已建成的规则
    void queryClient.invalidateQueries({ queryKey: ['firewall', 'rules'] })
    if (failed.length === 0) {
      message.success($gettext('Created successfully'))
      onClose()
      return
    }
    // 已建成的移出表单
    form.setFieldsValue({
      ports: [...new Set(failed.map(({ item }) => item.port))].join(','),
      address: [...new Set(failed.map(({ item }) => item.address))].filter(Boolean),
    })
    setFailures(
      failed.map(({ item: { port, address }, reason }) => ({
        name: [port, address].filter(Boolean).join(' '),
        reason,
      })),
    )
  }

  return (
    <Form form={form} layout="vertical" initialValues={defaultModel}>
      <Form.Item
        name="ports"
        label={$gettext('Port')}
        rules={[
          {
            required: true,
            validator: async (_, text?: string) => {
              const ports = splitPorts(text)
              if (ports.length === 0) throw new Error($gettext('This field is required'))
              const invalid = ports.filter((port) => !parsePort(port))
              if (invalid.length > 0) {
                throw new Error($gettext('Invalid port: %{ port }', { port: invalid.join(', ') }))
              }
            },
          },
        ]}
      >
        <Input placeholder="80,443,8000-9000" />
      </Form.Item>
      <FormGrid columns={2}>
        <StrategyField />
        <Form.Item name="direction" label={$gettext('Direction')}>
          <Radio.Group optionType="button" options={directionOptions()} />
        </Form.Item>
        <Form.Item name="protocol" label={$gettext('Transport Protocol')}>
          <Radio.Group optionType="button" options={protocolOptions} />
        </Form.Item>
        <FamilyField />
      </FormGrid>
      <AddressField />
      <FailureAlert failures={failures} />
      <ModalFooter okText={$gettext('Create')} onOk={handleCreate} onCancel={onClose} />
    </Form>
  )
}

/** 丢弃或拒绝面板、SSH 端口时提醒 */
function StrategyField() {
  const strategy = Form.useWatch('strategy')
  const direction = Form.useWatch('direction')
  const protocol = Form.useWatch('protocol')
  const ports = Form.useWatch('ports')
  const ranges = strategy === 'accept' ? [] : splitPorts(ports).map(parsePort)
  const scopes = ranges.flatMap((range) => (range ? [{ direction, protocol, range }] : []))
  const risky = useAccessRisks(scopes).length > 0

  return (
    <Form.Item
      name="strategy"
      label={$gettext('Strategy')}
      extra={risky && <AccessRisk scopes={scopes} />}
    >
      <Radio.Group optionType="button" options={strategyOptions()} />
    </Form.Item>
  )
}

/** 填了地址时由地址决定 */
function FamilyField() {
  const address = Form.useWatch('address')
  const families = new Set(filledAddresses(address).map(ipFamily))
  const label = $gettext('Network Protocol')

  if (families.size === 0) {
    return (
      <Form.Item name="family" label={label}>
        <Radio.Group optionType="button" options={familyOptions} />
      </Form.Item>
    )
  }
  return (
    <Form.Item label={label}>
      {familyOptions
        .filter(({ value }) => families.has(value as 'ipv4' | 'ipv6'))
        .map((option) => (
          <Tag key={option.value}>{option.label}</Tag>
        ))}
    </Form.Item>
  )
}

function AddressField() {
  const direction = Form.useWatch('direction')
  const outbound = direction === 'out'

  return (
    <Form.Item
      // 切换方向时清掉上次的校验结果
      key={direction}
      name="address"
      // 入站规则的地址是来源，出站规则的是目的地
      label={outbound ? $gettext('Target address') : $gettext('Source address')}
      rules={outbound ? [requiredList()] : undefined}
      extra={
        <>
          <div>{$gettext('IP or IP range: 172.16.0.1 or 172.16.0.0/16')}</div>
          {!outbound && <div>{$gettext('Leave empty to match all addresses')}</div>}
        </>
      }
    >
      <ListInput placeholder="172.16.0.0/16" />
    </Form.Item>
  )
}
