import { useCountDown } from 'ahooks'
import { Alert, Form, Input, Select, Switch } from 'antd'

import disk from '@/api/panel/toolbox-disk'
import PathPicker from '@/components/common/PathPicker'
import AppModal from '@/components/system/AppModal'
import DataTable from '@/components/system/DataTable'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { formatBytes } from '@/utils/file'
import { $gettext, $pgettext } from '@/utils/gettext'
import { toOptions } from '@/utils/options'

import { devicePath, firstPartition, refreshDisks, volumesOf, type BlockDevice } from './devices'

export interface DeviceAction {
  type: 'mount' | 'format' | 'init'
  device: BlockDevice
}

interface DeviceModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  action?: DeviceAction
  /** 接着执行下一步，已换成别的操作时不变 */
  onNext: (update: (current?: DeviceAction) => DeviceAction | undefined) => void
}

const actionLabel = (type: DeviceAction['type']) => {
  switch (type) {
    case 'mount':
      return $gettext('Mount')
    case 'format':
      return $pgettext('disk action', 'Format')
    case 'init':
      return $gettext('Initialize')
  }
}

export default function DeviceModal({ open, onOpenChange, action, onNext }: DeviceModalProps) {
  if (!action) return null
  const { type, device } = action
  const onClose = () => onOpenChange(false)

  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={`${actionLabel(type)} - ${device.name}`}
    >
      {type === 'mount' ? (
        <MountForm device={device} onClose={onClose} />
      ) : (
        <EraseForm
          type={type}
          device={device}
          onClose={onClose}
          // 格式化后接着挂载
          onDone={(next) =>
            onNext((current) => (current === action ? { type: 'mount', device: next } : current))
          }
        />
      )}
    </AppModal>
  )
}

interface MountModel {
  path: string
  writeFstab: boolean
  option: string
}

function MountForm({ device, onClose }: { device: BlockDevice; onClose: () => void }) {
  const [form] = Form.useForm<MountModel>()

  const handleSubmit = async () => {
    const values: MountModel = form.getFieldsValue(true)
    await disk.mount(devicePath(device), values.path, values.writeFstab, values.option)
    refreshDisks()
    message.success($gettext('Mounted successfully'))
    onClose()
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={{ path: `/mnt/${device.name}`, writeFstab: false, option: '' }}
    >
      <Form.Item name="path" label={$gettext('Mount Path')} rules={[{ required: true }]}>
        <PathPicker dir fallback="/mnt" placeholder={$gettext('e.g., /mnt/data')} />
      </Form.Item>
      <Form.Item name="writeFstab" label={$gettext('Auto-mount on boot')}>
        <Switch />
      </Form.Item>
      <MountOptions />
      <ModalFooter okText={$gettext('Mount')} onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}

/** 挂载选项只写入 fstab */
function MountOptions() {
  if (!Form.useWatch('writeFstab')) return null
  return (
    <Form.Item name="option" label={$gettext('Mount Options')}>
      <Input placeholder={$gettext('e.g., defaults,noatime')} />
    </Form.Item>
  )
}

interface EraseFormProps extends DeviceAction {
  onClose: () => void
  onDone: (device: BlockDevice) => void
}

function EraseForm({ type, device, onClose, onDone }: EraseFormProps) {
  const [form] = Form.useForm<{ fsType: string }>()
  const [left] = useCountDown({ leftTime: 5000 })
  const seconds = Math.ceil(left / 1000)
  const label = actionLabel(type)

  const handleSubmit = async () => {
    const { fsType } = form.getFieldsValue(true)
    if (type === 'init') {
      await disk.init(device.name, fsType)
      message.success($gettext('Disk initialized successfully'))
      onDone({ ...device, name: firstPartition(device.name), type: 'part' })
    } else {
      await disk.format(devicePath(device), fsType)
      message.success($gettext('Formatted successfully'))
      onDone(device)
    }
    refreshDisks()
  }

  return (
    <Form form={form} layout="vertical" initialValues={{ fsType: 'ext4' }}>
      <Alert
        showIcon
        type="error"
        className="mb-4"
        title={
          type === 'init'
            ? $gettext(
                'Warning: This will delete all partitions and create a single partition. All data will be lost!',
              )
            : $gettext('Warning: Formatting will erase all data!')
        }
      />
      <DataTable<BlockDevice>
        rowKey="name"
        size="small"
        className="mb-6"
        columns={[
          { title: $gettext('Device'), key: 'name', dataIndex: 'name', minWidth: 100 },
          {
            title: $gettext('Mount Point'),
            key: 'mountpoint',
            minWidth: 120,
            className: 'break-all',
            render: (_, row) => row.mountpoint || '-',
          },
          {
            title: $gettext('FS'),
            key: 'fstype',
            width: 110,
            render: (_, row) => row.fstype || '-',
          },
          {
            title: $gettext('Size'),
            key: 'size',
            width: 100,
            align: 'end',
            render: (_, row) => formatBytes(row.size),
          },
        ]}
        dataSource={volumesOf(device)}
      />
      <Form.Item name="fsType" label={$gettext('Filesystem Type')}>
        <Select options={toOptions(['ext4', 'ext3', 'xfs', 'btrfs'])} />
      </Form.Item>
      <ModalFooter
        okText={seconds > 0 ? `${label} (${seconds}s)` : label}
        okButtonProps={{ danger: true, disabled: seconds > 0 }}
        onOk={handleSubmit}
        onCancel={onClose}
      />
    </Form>
  )
}
