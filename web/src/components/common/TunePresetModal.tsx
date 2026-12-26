import { useQuery } from '@tanstack/react-query'
import { Alert, Form, InputNumber, Select } from 'antd'

import home from '@/api/panel/home'
import AppModal from '@/components/system/AppModal'
import LoadState from '@/components/system/LoadState'
import ModalFooter from '@/components/system/ModalFooter'
import { $gettext } from '@/utils/gettext'
import type { TunePreset } from '@/utils/tune'
import type { TuneProfile } from '@/utils/tunepreset'

interface TunePresetModalProps extends Omit<TunePreset, 'apply'> {
  open: boolean
  onOpenChange: (open: boolean) => void
  scenarioLabel?: string
  onGenerate: (profile: TuneProfile) => void
}

interface ProfileForm extends Pick<TuneProfile, 'disk' | 'scenario'> {
  memoryMB?: number | null
  cpuCores?: number | null
  connections: number | null
}

const diskOptions = [
  { label: 'HDD', value: 'hdd' },
  { label: 'SSD', value: 'ssd' },
  { label: 'NVMe', value: 'nvme' },
]

export default function TunePresetModal({
  open,
  onOpenChange,
  fields,
  scenarioOptions = [],
  scenarioLabel,
  memoryRatio,
  onGenerate,
}: TunePresetModalProps) {
  // 放在弹窗外，再次打开时保留上次的输入
  const [form] = Form.useForm<ProfileForm>()
  const { data, error, refetch } = useQuery({
    queryKey: ['home', 'current', [], []],
    queryFn: () => home.current([], []),
    enabled: open,
    staleTime: Infinity,
  })

  // 探测不到的项留空
  const initialValues = (): ProfileForm => ({
    ...(data.mem?.total && {
      memoryMB: Math.round((data.mem.total / 1024 / 1024) * memoryRatio),
    }),
    ...(data.cpus?.length && { cpuCores: data.cpus.length }),
    disk: 'ssd',
    scenario: scenarioOptions[0]?.value ?? '',
    connections: 200,
  })

  const handleGenerate = () => {
    const values: ProfileForm = form.getFieldsValue(true)
    onGenerate({
      ...values,
      memoryMB: values.memoryMB ?? 1024,
      cpuCores: values.cpuCores ?? 1,
      connections: values.connections ?? 200,
    })
    onOpenChange(false)
  }

  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={$gettext('Generate Recommended Configuration')}
    >
      <Alert
        showIcon
        type="info"
        className="mb-4"
        title={$gettext(
          'Generates recommended values based on the server profile and fills them into the form. Review the values and save manually.',
        )}
      />
      {data ? (
        <Form form={form} layout="vertical" initialValues={initialValues()}>
          {fields.includes('memory') && (
            <Form.Item name="memoryMB" label={$gettext('Memory (MB)')}>
              <InputNumber
                className="w-full"
                min={128}
                placeholder={$gettext('Memory allocated to this service')}
              />
            </Form.Item>
          )}
          {fields.includes('cpu') && (
            <Form.Item name="cpuCores" label={$gettext('CPU Cores')}>
              <InputNumber className="w-full" min={1} />
            </Form.Item>
          )}
          {fields.includes('disk') && (
            <Form.Item name="disk" label={$gettext('Disk Type')}>
              <Select options={diskOptions} />
            </Form.Item>
          )}
          {scenarioOptions.length > 0 && (
            <Form.Item name="scenario" label={scenarioLabel || $gettext('Scenario')}>
              <Select options={scenarioOptions} />
            </Form.Item>
          )}
          {fields.includes('connections') && (
            <Form.Item name="connections" label={$gettext('Max Connections')}>
              <InputNumber className="w-full" min={10} />
            </Form.Item>
          )}
        </Form>
      ) : (
        <LoadState error={error} onRetry={refetch} />
      )}
      <ModalFooter
        okText={$gettext('Generate')}
        okButtonProps={{ disabled: !data }}
        onOk={handleGenerate}
        onCancel={() => onOpenChange(false)}
      />
    </AppModal>
  )
}
