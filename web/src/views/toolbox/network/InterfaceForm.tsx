import { Descriptions, Flex, Form, Input, InputNumber, Select, Switch, Typography } from 'antd'

import toolboxNetwork, {
  type NetworkFamilyConfig,
  type NetworkInterface,
  type NetworkInterfaceConfig,
  type NetworkInterfaceState,
} from '@/api/panel/toolbox-network'
import ListInput from '@/components/common/ListInput'
import FormGrid from '@/components/system/FormGrid'
import ModalFooter from '@/components/system/ModalFooter'
import { confirmAction } from '@/utils/confirm'
import { $gettext } from '@/utils/gettext'

// 自动获取时配置为空，回填当前生效的值
const fillFamily = (
  config: NetworkFamilyConfig,
  current: NetworkInterfaceState,
): NetworkFamilyConfig => ({
  ...config,
  addresses: config.addresses.length > 0 ? config.addresses : current.addresses,
  gateway: config.gateway || current.gateway,
  dns: config.dns.length > 0 ? config.dns : current.dns,
})

const fromInterface = (item: NetworkInterface): NetworkInterfaceConfig => ({
  name: item.name,
  mtu: item.configured_mtu || item.current_mtu,
  ipv4: fillFamily(item.ipv4, item.current_ipv4),
  ipv6: fillFamily(item.ipv6, item.current_ipv6),
})

const cleanList = (values: string[]) => values.map((value) => value.trim()).filter(Boolean)

const cleanFamily = (
  family: NetworkFamilyConfig,
  config: NetworkFamilyConfig,
  current: NetworkInterfaceState,
): NetworkFamilyConfig => {
  if (family.mode === 'disabled') {
    return { mode: 'disabled', addresses: [], gateway: '', auto_dns: false, dns: [] }
  }
  const addresses = cleanList(family.addresses)
  const gateway = family.gateway.trim()
  const dns = cleanList(family.dns)
  if (family.mode === 'manual') return { ...family, addresses, gateway, dns }
  // 自动获取时去掉回填的值，否则会变成静态配置
  const configured = (saved: string[], live: string[]) => (value: string) =>
    saved.includes(value) || !live.includes(value)
  return {
    ...family,
    addresses: addresses.filter(configured(config.addresses, current.addresses)),
    gateway: !config.gateway && gateway === current.gateway ? '' : gateway,
    // 不接受自动分配的 DNS 时，列出的都是手动指定
    dns: family.auto_dns ? dns.filter(configured(config.dns, current.dns)) : dns,
  }
}

const toPayload = (
  values: NetworkInterfaceConfig,
  item: NetworkInterface,
): NetworkInterfaceConfig => ({
  name: values.name,
  mtu: !item.configured_mtu && values.mtu === item.current_mtu ? 0 : values.mtu || 0,
  ipv4: cleanFamily(values.ipv4, item.ipv4, item.current_ipv4),
  ipv6: cleanFamily(values.ipv6, item.ipv6, item.current_ipv6),
})

const modeLabel = (mode: NetworkFamilyConfig['mode']) => {
  switch (mode) {
    case 'auto':
      return $gettext('Automatic')
    case 'manual':
      return $gettext('Manual')
    case 'disabled':
      return $gettext('Disabled')
  }
}

const summaryOf = ({ mtu, ipv4, ipv6 }: NetworkInterfaceConfig) => [
  ...[
    { label: $gettext('IPv4'), family: ipv4 },
    { label: $gettext('IPv6'), family: ipv6 },
  ].flatMap(({ label, family: { mode, addresses, gateway, auto_dns, dns } }) => [
    {
      label: `${label} ${$gettext('Address')}`,
      value: [mode !== 'manual' && modeLabel(mode), ...addresses].filter(Boolean).join('\n'),
    },
    { label: `${label} ${$gettext('Default Gateway')}`, value: gateway },
    {
      label: `${label} DNS`,
      value: [auto_dns && $gettext('Automatic'), ...dns].filter(Boolean).join('\n'),
    },
  ]),
  { label: $gettext('MTU'), value: mtu ? String(mtu) : '' },
]

/** 只列出改动的项，写改后的值 */
const changesOf = (next: NetworkInterfaceConfig, prev: NetworkInterfaceConfig) => {
  const before = summaryOf(prev)
  return summaryOf(next).filter(({ value }, index) => value !== before[index]!.value)
}

interface InterfaceFormProps {
  editItem: NetworkInterface
  /** ifupdown 不支持单独设置是否接受自动分配的 DNS */
  autoDns: boolean
  onApplied: (confirmTimeout: number) => void
  onClose: () => void
}

export default function InterfaceForm({
  editItem,
  autoDns,
  onApplied,
  onClose,
}: InterfaceFormProps) {
  const [form] = Form.useForm<NetworkInterfaceConfig>()

  const handleSave = async () => {
    const values: NetworkInterfaceConfig = form.getFieldsValue(true)
    const payload = toPayload(values, editItem)
    const changes = changesOf(payload, toPayload(fromInterface(editItem), editItem))
    const confirmed = await confirmAction({
      title: $gettext('Confirm Network Configuration Change'),
      content: (
        <Flex vertical gap="small">
          {changes.length > 0 && (
            <Descriptions
              size="small"
              column={1}
              classNames={{ content: 'whitespace-pre-line wrap-anywhere font-semibold' }}
              items={changes.map(({ label, value }) => ({
                key: label,
                label,
                children: value || '-',
              }))}
            />
          )}
          {$gettext(
            'Changing the primary IP address, gateway, or automatic address assignment may interrupt the panel connection. The change will be rolled back automatically unless you confirm it afterwards. Continue?',
          )}
        </Flex>
      ),
      okText: $gettext('Save and Apply'),
    })
    if (!confirmed) return
    const { confirm_timeout } = await toolboxNetwork.updateInterface(payload)
    onApplied(confirm_timeout)
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={fromInterface(editItem)}>
      <Typography.Title level={5}>{$gettext('IPv4')}</Typography.Title>
      <FamilyFields
        name="ipv4"
        autoDns={autoDns}
        addressLabel={$gettext('IPv4 Addresses')}
        addressPlaceholder={$gettext('CIDR, e.g. 192.168.1.10/24')}
        gatewayPlaceholder={$gettext('e.g. 192.168.1.1')}
        dnsLabel={$gettext('IPv4 DNS Servers')}
        dnsPlaceholder={$gettext('e.g. 1.1.1.1')}
      />
      <Typography.Title level={5}>{$gettext('IPv6')}</Typography.Title>
      <FamilyFields
        name="ipv6"
        autoDns={autoDns}
        addressLabel={$gettext('IPv6 Addresses')}
        addressPlaceholder={$gettext('CIDR, e.g. 2001:db8::10/64')}
        gatewayPlaceholder={$gettext('e.g. 2001:db8::1')}
        dnsLabel={$gettext('IPv6 DNS Servers')}
        dnsPlaceholder={$gettext('e.g. 2606:4700:4700::1111')}
      />
      <Typography.Title level={5}>{$gettext('Advanced Settings')}</Typography.Title>
      <Form.Item
        name="mtu"
        label={$gettext('MTU')}
        extra={$gettext('0 follows the system default')}
      >
        <InputNumber className="w-full" min={0} max={65535} />
      </Form.Item>
      <ModalFooter okText={$gettext('Save and Apply')} onOk={handleSave} onCancel={onClose} />
    </Form>
  )
}

interface FamilyFieldsProps {
  name: 'ipv4' | 'ipv6'
  autoDns: boolean
  addressLabel: string
  addressPlaceholder: string
  gatewayPlaceholder: string
  dnsLabel: string
  dnsPlaceholder: string
}

function FamilyFields({
  name,
  autoDns,
  addressLabel,
  addressPlaceholder,
  gatewayPlaceholder,
  dnsLabel,
  dnsPlaceholder,
}: FamilyFieldsProps) {
  const disabled = Form.useWatch([name, 'mode']) === 'disabled'

  return (
    <>
      <FormGrid columns={2}>
        <Form.Item name={[name, 'mode']} label={$gettext('Address Assignment')}>
          <Select
            options={[
              { label: modeLabel('auto'), value: 'auto' },
              { label: modeLabel('manual'), value: 'manual' },
              { label: modeLabel('disabled'), value: 'disabled' },
            ]}
          />
        </Form.Item>
        <Form.Item name={[name, 'gateway']} label={$gettext('Default Gateway')}>
          <Input disabled={disabled} placeholder={gatewayPlaceholder} />
        </Form.Item>
      </FormGrid>
      <Form.Item name={[name, 'addresses']} label={addressLabel}>
        <ListInput disabled={disabled} placeholder={addressPlaceholder} />
      </Form.Item>
      {autoDns && (
        <Form.Item name={[name, 'auto_dns']} label={$gettext('Accept Automatically Assigned DNS')}>
          <Switch disabled={disabled} />
        </Form.Item>
      )}
      <Form.Item name={[name, 'dns']} label={dnsLabel}>
        <ListInput disabled={disabled} placeholder={dnsPlaceholder} />
      </Form.Item>
    </>
  )
}
