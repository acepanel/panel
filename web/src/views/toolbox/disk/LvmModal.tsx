import { useQuery } from '@tanstack/react-query'
import { Form, Input, InputNumber, Select, Switch } from 'antd'

import disk from '@/api/panel/toolbox-disk'
import AppModal from '@/components/system/AppModal'
import LoadError from '@/components/system/LoadError'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { formatBytes } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

import {
  isDisk,
  isIdle,
  isSystemDisk,
  listKey,
  refreshDisks,
  volumesOf,
  type BlockDevice,
  type DiskListData,
} from './devices'
import { lvmSize, toGB, type LogicalVolume, type PhysicalVolume, type VolumeGroup } from './lvm'

export type LvmAction =
  | { type: 'pv' }
  | { type: 'vg'; pvs: PhysicalVolume[] }
  | { type: 'lv'; group: VolumeGroup }
  | { type: 'extend'; volume: LogicalVolume; group: VolumeGroup }

interface LvmModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  action?: LvmAction
}

const titleOf = (action: LvmAction) => {
  switch (action.type) {
    case 'pv':
      return $gettext('Create PV')
    case 'vg':
      return $gettext('Create VG')
    case 'lv':
      return `${$gettext('Create LV')} - ${action.group.field_0}`
    case 'extend':
      return `${$gettext('Extend LV')} - ${action.volume.field_0}`
  }
}

export default function LvmModal({ open, onOpenChange, action }: LvmModalProps) {
  if (!action) return null
  const onClose = () => onOpenChange(false)

  return (
    <AppModal open={open} onOpenChange={onOpenChange} size="sm" title={titleOf(action)}>
      {action.type === 'pv' && <CreatePV onClose={onClose} />}
      {action.type === 'vg' && <CreateVG pvs={action.pvs} onClose={onClose} />}
      {action.type === 'lv' && <CreateLV group={action.group} onClose={onClose} />}
      {action.type === 'extend' && (
        <ExtendLV volume={action.volume} group={action.group} onClose={onClose} />
      )}
    </AppModal>
  )
}

/** 可作物理卷的设备，同一阵列在每块成员盘下都有 */
const candidates = (disks: BlockDevice[]) => {
  const devices = disks
    .filter((item) => isDisk(item) && !isSystemDisk(item))
    .flatMap(volumesOf)
    .filter((device) => isIdle(device) && !['lvm', 'crypt'].includes(device.type))
  return [...new Map(devices.map((device) => [device.name, device])).values()]
}

function CreatePV({ onClose }: { onClose: () => void }) {
  const [form] = Form.useForm<{ device: string }>()
  const { data, error, isPending, refetch } = useQuery<DiskListData>({
    queryKey: listKey,
    queryFn: () => muteAlert(() => disk.list()),
  })
  const devices = candidates(data?.disks ?? [])

  const handleSubmit = async () => {
    await disk.createPV(form.getFieldsValue(true).device)
    refreshDisks()
    message.success($gettext('Physical volume created successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical">
      <Form.Item
        name="device"
        label={$gettext('Device')}
        rules={[{ required: true }]}
        extra={
          devices.some(({ fstype }) => fstype) &&
          $gettext('Devices that already contain a filesystem cannot be selected')
        }
      >
        <Select
          loading={isPending}
          notFoundContent={error ? <LoadError error={error} onRetry={refetch} /> : undefined}
          options={devices.map(({ name, size, fstype }) => ({
            label: `${name} (${[formatBytes(size), fstype].filter(Boolean).join(', ')})`,
            value: name,
            // 已有文件系统时 pvcreate 会拒绝
            disabled: !!fstype,
          }))}
          placeholder={$gettext('Select device')}
          showSearch={{ optionFilterProp: 'label' }}
        />
      </Form.Item>
      <ModalFooter okText={$gettext('Create')} onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}

function CreateVG({ pvs, onClose }: { pvs: PhysicalVolume[]; onClose: () => void }) {
  const [form] = Form.useForm<{ name: string; devices: string[] }>()

  const handleSubmit = async () => {
    const { name, devices } = form.getFieldsValue(true)
    await disk.createVG(name, devices)
    refreshDisks()
    message.success($gettext('Volume group created successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={{ name: '', devices: [] }}>
      <Form.Item name="name" label={$gettext('VG Name')} rules={[{ required: true }]}>
        <Input placeholder={$gettext('Enter VG name')} />
      </Form.Item>
      <Form.Item
        name="devices"
        label={$gettext('Physical Volumes')}
        rules={[{ required: true, type: 'array' }]}
      >
        <Select
          mode="multiple"
          options={pvs
            .filter((pv) => !pv.field_1)
            .map((pv) => ({
              label: `${pv.field_0} (${lvmSize(pv.field_2)})`,
              value: pv.field_0,
            }))}
          placeholder={$gettext('Select PVs')}
          showSearch={{ optionFilterProp: 'label' }}
          notFoundContent={$gettext('No physical volumes')}
        />
      </Form.Item>
      <ModalFooter okText={$gettext('Create')} onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}

interface SizeFieldProps {
  label: string
  group: VolumeGroup
  /** 扩容时先写现有大小 */
  current?: string
}

function SizeField({ label, group, current }: SizeFieldProps) {
  return (
    <Form.Item
      name="size"
      label={label}
      // 超出时提示而不自动改小，逻辑卷扩大后不能缩回
      rules={[{ required: true }, { type: 'number', max: toGB(group.field_4) }]}
      extra={[
        current && `${$gettext('Size')}: ${lvmSize(current)}`,
        `${$gettext('Available')}: ${lvmSize(group.field_4)}`,
      ]
        .filter(Boolean)
        .join(' · ')}
    >
      <InputNumber className="w-full" min={1} precision={0} />
    </Form.Item>
  )
}

function CreateLV({ group, onClose }: { group: VolumeGroup; onClose: () => void }) {
  const [form] = Form.useForm<{ name: string; size: number }>()

  const handleSubmit = async () => {
    const { name, size } = form.getFieldsValue(true)
    await disk.createLV(name, group.field_0, size)
    refreshDisks()
    message.success($gettext('Logical volume created successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={{ name: '', size: 1 }}>
      <Form.Item name="name" label={$gettext('LV Name')} rules={[{ required: true }]}>
        <Input placeholder={$gettext('Enter LV name')} />
      </Form.Item>
      <SizeField label={$gettext('Size (GB)')} group={group} />
      <ModalFooter okText={$gettext('Create')} onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}

interface ExtendLVProps {
  volume: LogicalVolume
  group: VolumeGroup
  onClose: () => void
}

function ExtendLV({ volume, group, onClose }: ExtendLVProps) {
  const [form] = Form.useForm<{ size: number; resize: boolean }>()

  const handleSubmit = async () => {
    const { size, resize } = form.getFieldsValue(true)
    await disk.extendLV(volume.field_3, size, resize)
    refreshDisks()
    message.success($gettext('Logical volume extended successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={{ size: 1, resize: true }}>
      <SizeField label={$gettext('Extend Size (GB)')} group={group} current={volume.field_2} />
      <Form.Item name="resize" label={$gettext('Auto Resize Filesystem')}>
        <Switch />
      </Form.Item>
      <ModalFooter okText={$gettext('Extend LV')} onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}
