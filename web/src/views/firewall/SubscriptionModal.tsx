import { Flex, Form, Input, Radio, Select, Switch, Typography } from 'antd'
import { useState } from 'react'

import firewall from '@/api/panel/firewall'
import type { CronType } from '@/components/common/cron'
import CronSelector from '@/components/common/CronSelector'
import AppModal from '@/components/system/AppModal'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 空表示创建 */
  subscription?: any
}

export default function SubscriptionModal({ open, onOpenChange, subscription }: Props) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      title={
        subscription
          ? `${$gettext('Edit Subscription')} - ${subscription.name}`
          : $gettext('Create Subscription')
      }
    >
      <SubscriptionForm subscription={subscription} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

// 秒级与开机触发不生效，每分钟拉取过频
const excludedSchedules: CronType[] = ['every-second', 'every-n-seconds', 'every-minute', 'reboot']

// 时刻随机，避免各面板同时请求列表源
const newModel = () => ({
  name: '',
  type: 'block',
  url: '',
  schedule: `${Math.floor(Math.random() * 60)} ${Math.floor(Math.random() * 24)} * * *`,
  status: true,
})

type Model = ReturnType<typeof newModel>

function SubscriptionForm({ subscription, onClose }: { subscription?: any; onClose: () => void }) {
  const [form] = Form.useForm<Model>()
  const [initial] = useState<Model>(() => {
    const { name, type, url, schedule, status } = subscription ?? newModel()
    return { name, type, url, schedule, status }
  })

  const handleSubmit = async () => {
    const values: Model = form.getFieldsValue(true)
    try {
      if (subscription) await firewall.updateSubscription(subscription.id, values)
      else await firewall.createSubscription(values)
      message.success(
        subscription ? $gettext('Saved successfully') : $gettext('Created successfully'),
      )
      onClose()
    } finally {
      // 应用失败时订阅可能已保存
      void queryClient.invalidateQueries({ queryKey: ['firewall', 'subscriptions'] })
    }
  }

  return (
    <Form form={form} layout="vertical" initialValues={initial}>
      <PresetSelect />
      <Form.Item name="name" label={$gettext('Name')} rules={[{ required: true }]}>
        <Input placeholder={$gettext('Subscription name')} />
      </Form.Item>
      <Form.Item
        name="type"
        label={$gettext('Type')}
        extra={$gettext(
          'Blacklists drop new inbound connections from the listed addresses, including those to ports published by containers. Whitelists exempt the listed addresses from blacklists without opening any port. Addresses accepted by your own port or IP rules are never blocked, nor are private and reserved addresses.',
        )}
      >
        <Radio.Group
          optionType="button"
          options={[
            { label: $gettext('Blacklist'), value: 'block' },
            { label: $gettext('Whitelist'), value: 'allow' },
          ]}
        />
      </Form.Item>
      <Form.Item
        name="url"
        label={$gettext('List URL')}
        rules={[{ required: true }]}
        extra={$gettext('Plain text list with one IP, CIDR or IP range per line')}
      >
        <Input />
      </Form.Item>
      <Form.Item name="schedule" label={$gettext('Update Schedule')} rules={[{ required: true }]}>
        <CronSelector exclude={excludedSchedules} />
      </Form.Item>
      <Form.Item name="status" label={$gettext('Enabled')}>
        <Switch />
      </Form.Item>
      <ModalFooter
        okText={subscription ? $gettext('Save') : $gettext('Create')}
        onOk={handleSubmit}
        onCancel={onClose}
      />
    </Form>
  )
}

/** 选中后填入名称、类型和链接 */
function PresetSelect() {
  const form = Form.useFormInstance<Model>()
  const url = Form.useWatch('url')

  const presets = [
    {
      label: 'FireHOL Level 1',
      value: 'https://iplists.firehol.org/files/firehol_level1.netset',
      description: $gettext('Hijacked networks and botnet servers, few false positives'),
    },
    {
      label: 'blocklist.de',
      value: 'https://lists.blocklist.de/lists/all.txt',
      description: $gettext('Addresses that attacked its reporting servers in the last 48 hours'),
    },
    {
      label: 'AbuseIPDB',
      value: 'https://iplists.firehol.org/files/abuseipdb_1d.ipset',
      description: $gettext('Addresses reported with full confidence in the last day'),
    },
    {
      label: 'NetAPI',
      value: 'https://netapi.com/api2/netapi-compromised-ips.txt',
      description: $gettext('Addresses that attacked its honeypots in the last 48 hours'),
    },
    {
      label: $gettext('USTC'),
      value: 'https://blackip.ustc.edu.cn/list.php?txt',
      description: $gettext(
        'Attack sources collected by the university, combined with several public lists',
      ),
    },
  ]
  const preset = presets.find(({ value }) => value === url)

  const handleChange = (url: string) => {
    const { label } = presets.find(({ value }) => value === url)!
    form.setFieldsValue({ name: label, type: 'block', url })
  }

  return (
    <Form.Item
      label={$gettext('Presets')}
      extra={$gettext('Choose a well-known blacklist to fill in the form')}
    >
      <Select
        options={presets}
        value={preset?.value}
        onChange={handleChange}
        listHeight={320}
        optionRender={({ label, data }) => (
          <Flex vertical>
            {label}
            <Typography.Text type="secondary" className="text-xs whitespace-normal">
              {data.description}
            </Typography.Text>
          </Flex>
        )}
      />
    </Form.Item>
  )
}
