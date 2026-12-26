import { useQuery } from '@tanstack/react-query'
import { Collapse, Form, Radio } from 'antd'
import { useState } from 'react'

import app from '@/api/panel/app'
import AppModal from '@/components/system/AppModal'
import ModalFooter from '@/components/system/ModalFooter'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { notifyTaskSubmitted } from '@/utils/task'

import CustomFields, { type CustomParams } from './CustomFields'
import type { Item } from './items'

interface VersionModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  item?: Item
}

/** 安装应用或运行环境 */
export default function VersionModal({ open, onOpenChange, item }: VersionModalProps) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={`${$gettext('Install')} ${item?.name}`}
    >
      {item && <VersionForm item={item} onClose={() => onOpenChange(false)} />}
    </AppModal>
  )
}

interface VersionModel extends CustomParams {
  channel?: string
}

function VersionForm({ item, onClose }: { item: Item; onClose: () => void }) {
  const { channels, customSlug } = item
  const [form] = Form.useForm<VersionModel>()
  const channel = Form.useWatch('channel', form)
  const log = channels.find(({ slug }) => slug === channel)?.log

  const {
    data: custom,
    error,
    refetch,
  } = useQuery<CustomParams>({
    queryKey: ['app', 'getCustom', customSlug],
    queryFn: () => muteAlert(() => app.getCustom(customSlug!)),
    enabled: !!customSlug,
  })
  const [expanded, setExpanded] = useState<string[]>()
  // 已保存过参数时展开，安装时会用上，读取失败时也展开以显示原因
  const activeKey = expanded ?? (error || custom?.pre_script || custom?.args ? ['custom'] : [])

  const handleInstall = async () => {
    const { channel, pre_script, args } = form.getFieldsValue(true)
    if (form.isFieldsTouched(['pre_script', 'args'])) {
      await app.saveCustom(customSlug!, { pre_script, args })
    }
    await item.install(channel ?? null)
    notifyTaskSubmitted()
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={{ channel: channels[0]?.slug }}>
      {channels.length > 0 ? (
        <Form.Item name="channel" label={$gettext('Channel')}>
          <Radio.Group
            optionType="button"
            className="flex flex-wrap gap-y-2"
            options={channels.map(({ slug, name, version }) => ({
              value: slug,
              label: `${name} (${version})`,
            }))}
          />
        </Form.Item>
      ) : (
        <Form.Item label={$gettext('Version')}>{item.latestVersion}</Form.Item>
      )}
      {log && (
        <Form.Item label={$gettext('Release Log')}>
          <pre className="cus-scroll-y max-h-50 rounded-md bg-[var(--ant-color-fill-tertiary)] p-3 wrap-break-word whitespace-pre-wrap">
            {log}
          </pre>
        </Form.Item>
      )}
      {customSlug && (
        <Collapse
          activeKey={activeKey}
          onChange={setExpanded}
          items={[
            {
              key: 'custom',
              label: $gettext('Advanced Settings'),
              children: <CustomFields data={custom} error={error} onRetry={refetch} />,
            },
          ]}
        />
      )}
      <ModalFooter okText={$gettext('Install')} onOk={handleInstall} onCancel={onClose} />
    </Form>
  )
}
