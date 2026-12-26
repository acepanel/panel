import { Descriptions, Flex, Form, InputNumber, Radio, Switch, Tag } from 'antd'

import tamper from '@/api/panel/tamper'
import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import FormActions from '@/components/system/FormActions'
import FormSection from '@/components/system/FormSection'
import { useDraftForm } from '@/hooks/useDraftForm'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

interface Setting {
  enabled: boolean
  mode: 'chattr' | 'ebpf'
  block_new_files: boolean
  log_days: number
}

const statusKey = ['tamper', 'status']

export default function SettingPane({ setting, ebpf }: { setting: Setting; ebpf: any }) {
  const { formProps, changed, getValues, sync, reset } = useDraftForm({
    queryKey: ['tamper', 'setting'],
    saved: setting,
  })

  const handleSave = async () => {
    const values = getValues()
    await tamper.saveSetting(values)
    queryClient.setQueryData(statusKey, (status: any) => ({ ...status, setting: values }))
    sync(values)
    void queryClient.invalidateQueries({ queryKey: ['tamper'] })
    message.success($gettext('Saved successfully'))
  }

  return (
    <Form {...formProps}>
      <FormSection>
        <Form.Item name="enabled" label={$gettext('Enable Protection')}>
          <Switch />
        </Form.Item>
        <Form.Item
          name="mode"
          label={$gettext('Protection Mode')}
          dependencies={['enabled']}
          rules={[
            ({ getFieldValue }) => ({
              validator: (_, mode) =>
                getFieldValue('enabled') && mode === 'ebpf' && !ebpf.available
                  ? Promise.reject($gettext('eBPF mode is not available, please activate it first'))
                  : Promise.resolve(),
            }),
          ]}
          extra={
            <>
              <ModeDescription />
              {!ebpf.available && <UnavailableReason ebpf={ebpf} />}
            </>
          }
        >
          <Radio.Group
            optionType="button"
            options={[
              { label: $gettext('File Lock (chattr)'), value: 'chattr' },
              { label: 'eBPF-LSM', value: 'ebpf', disabled: !ebpf.available },
            ]}
          />
        </Form.Item>
        <Form.Item
          name="block_new_files"
          label={$gettext('Block New Files')}
          extra={$gettext(
            'Reject newly created files of protected types in protected directories (denied by kernel in eBPF mode, deleted in chattr mode). When off, new files are logged and protected instead.',
          )}
        >
          <Switch />
        </Form.Item>
        <Form.Item
          name="log_days"
          label={$gettext('Log Retention (days)')}
          rules={[{ required: true }]}
        >
          <InputNumber className="w-full" min={1} max={365} />
        </Form.Item>
        <Form.Item label={$gettext('eBPF Environment')} className="col-span-full">
          <Descriptions
            size="small"
            column={{ xs: 1, md: 3 }}
            items={[
              {
                key: 'available',
                label: $gettext('eBPF Available'),
                children: (
                  <Tag color={ebpf.available ? 'green' : undefined}>
                    {ebpf.available ? $gettext('Available') : $gettext('Unavailable')}
                  </Tag>
                ),
              },
              {
                key: 'kernel',
                label: $gettext('Kernel Version'),
                children: ebpf.kernel_version || '-',
              },
              { key: 'lsm', label: $gettext('Active LSM'), children: ebpf.active_lsm || '-' },
            ]}
            classNames={{ content: 'break-all' }}
          />
        </Form.Item>
      </FormSection>
      <FormActions dirty={changed.length > 0} onReset={reset} onSave={handleSave} />
    </Form>
  )
}

function ModeDescription() {
  const mode = Form.useWatch('mode')
  return mode === 'chattr'
    ? $gettext(
        'Locks files with the immutable attribute, enforced by the kernel at the VFS layer. Works on all distributions with no kernel dependency. Blocks tampering by web processes, but not root.',
      )
    : $gettext(
        'Intercepts write/delete/rename via eBPF-LSM with per-process tracing. More precise and auditable, but requires the bpf LSM to be active in the kernel.',
      )
}

function UnavailableReason({ ebpf }: { ebpf: any }) {
  const handleActivate = async () => {
    await tamper.activateEBPF()
    message.success($gettext('The server is rebooting, please reconnect later'))
  }

  return (
    <Flex vertical align="start" gap="small" className="my-2">
      <span className="text-warning">{`eBPF-LSM: ${ebpf.reason || $gettext('Unavailable')}`}</span>
      {!ebpf.bpf_lsm_active && ebpf.kernel_version && (
        <ConfirmDialog
          type="danger"
          countdown={5}
          title={$gettext('Activate eBPF LSM')}
          content={$gettext(
            'The panel will modify the kernel boot parameters (append bpf to the LSM list) and reboot the server immediately. All services will be interrupted during the reboot. Continue?',
          )}
          okText={$gettext('Continue')}
          onConfirm={handleActivate}
        >
          <AppButton danger>{$gettext('Activate eBPF and Reboot')}</AppButton>
        </ConfirmDialog>
      )}
    </Flex>
  )
}
