import { useQuery } from '@tanstack/react-query'
import { Form, Input } from 'antd'

import disk from '@/api/panel/toolbox-disk'
import PathPicker from '@/components/common/PathPicker'
import SuggestInput from '@/components/common/SuggestInput'
import AppModal from '@/components/system/AppModal'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { formatBytes } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { toOptions } from '@/utils/options'

import { listKey, refreshDisks, volumesOf, type DiskListData } from './devices'

export interface FstabEntry {
  device: string
  mount_point: string
  fs_type: string
  options: string
}

interface FstabModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 不传时新增 */
  entry?: FstabEntry
}

export default function FstabModal({ open, onOpenChange, entry }: FstabModalProps) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={entry ? `${$gettext('Edit')} - ${entry.mount_point}` : $gettext('Add Mount')}
    >
      <FstabForm entry={entry} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

const defaults: FstabEntry = {
  device: '',
  mount_point: '',
  fs_type: 'ext4',
  // 盘被拔掉后仍能开机
  options: 'defaults,nofail',
}

function FstabForm({ entry, onClose }: { entry?: FstabEntry; onClose: () => void }) {
  const [form] = Form.useForm<FstabEntry>()
  const isSwap = Form.useWatch('fs_type', form) === 'swap'
  const { data } = useQuery<DiskListData>({
    queryKey: listKey,
    queryFn: () => muteAlert(() => disk.list()),
  })
  const volumes = (data?.disks ?? [])
    .flatMap(volumesOf)
    .filter(({ uuid, fstype }) => uuid && fstype && !fstype.endsWith('_member'))

  const handleDevice = (value: string) => {
    const volume = volumes.find(({ uuid }) => value === `UUID=${uuid}`)
    if (volume) form.setFieldValue('fs_type', volume.fstype)
  }

  const handleSubmit = async () => {
    const values: FstabEntry = form.getFieldsValue(true)
    const payload = { ...values, mount_point: isSwap ? '' : values.mount_point }
    if (entry) {
      await disk.fstabUpdate({
        ...payload,
        old_device: entry.device,
        old_mount_point: entry.mount_point,
      })
      message.success($gettext('Saved successfully'))
    } else {
      await disk.fstabCreate(payload)
      message.success($gettext('Added successfully'))
    }
    refreshDisks()
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={entry ?? defaults}>
      {/* 根分区只能改选项 */}
      {entry?.mount_point !== '/' && (
        <>
          <Form.Item name="device" label={$gettext('Device')} rules={[{ required: true }]}>
            <SuggestInput
              placeholder="/dev/sdb1"
              options={volumes.map(({ name, uuid, fstype, size }) => ({
                label: `${name} (${fstype}, ${formatBytes(size)})`,
                value: `UUID=${uuid}`,
              }))}
              onSelect={handleDevice}
            />
          </Form.Item>
          <Form.Item
            name="fs_type"
            label={$gettext('Filesystem Type')}
            rules={[{ required: true }]}
          >
            <SuggestInput
              options={toOptions(['ext4', 'xfs', 'btrfs', 'nfs', 'cifs', 'tmpfs', 'swap'])}
            />
          </Form.Item>
          {!isSwap && (
            <Form.Item
              name="mount_point"
              label={$gettext('Mount Point')}
              rules={[{ required: true }]}
            >
              <PathPicker dir fallback="/mnt" placeholder={$gettext('e.g., /mnt/data')} />
            </Form.Item>
          )}
        </>
      )}
      <Form.Item name="options" label={$gettext('Mount Options')}>
        <Input placeholder={$gettext('e.g., defaults,noatime')} />
      </Form.Item>
      <ModalFooter
        okText={entry ? $gettext('Save') : $gettext('Add')}
        onOk={handleSubmit}
        onCancel={onClose}
      />
    </Form>
  )
}
