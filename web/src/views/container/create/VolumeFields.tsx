import { Form, Input, Select } from 'antd'
import type { KeyboardEvent } from 'react'

import DynamicInput from '@/components/common/DynamicInput'
import PathPicker from '@/components/common/PathPicker'
import { $gettext } from '@/utils/gettext'

import type { Volume } from './model'
import { format, required } from './rules'

export default function VolumeFields() {
  return (
    <Form.Item
      name="volumes"
      label={$gettext('Volume Mounts')}
      extra={$gettext(
        'Mount host directories or volumes into the container. Use absolute paths for host directories.',
      )}
    >
      <DynamicInput<Volume> onCreate={() => ({ host: '', container: '', mode: 'rw' })}>
        {(_, __, index) => <VolumeRow index={index} />}
      </DynamicInput>
    </Form.Item>
  )
}

function VolumeRow({ index }: { index: number }) {
  // 选择目录的弹窗不在行内，回车不交给列表处理
  const handleKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.target as Node)) e.stopPropagation()
  }

  return (
    <div
      className="flex items-start gap-2 max-md:flex-col max-md:items-stretch max-md:pb-2"
      onKeyDown={handleKeyDown}
    >
      <Form.Item
        name={['volumes', index, 'host']}
        className="mb-0 min-w-0 flex-1"
        rules={[
          required(),
          format(
            (path) => path.startsWith('/') || /^[a-zA-Z0-9][\w.-]+$/.test(path),
            $gettext('Invalid path'),
          ),
        ]}
      >
        <PathPicker dir placeholder={$gettext('Host Path / Volume')} />
      </Form.Item>
      <Form.Item
        name={['volumes', index, 'container']}
        className="mb-0 min-w-0 flex-1"
        rules={[required(), format((path) => path.startsWith('/'), $gettext('Invalid path'))]}
      >
        <Input placeholder={$gettext('Container Path')} />
      </Form.Item>
      <Form.Item name={['volumes', index, 'mode']} className="mb-0 md:w-30">
        <Select
          options={[
            { label: $gettext('Read-Write'), value: 'rw' },
            { label: $gettext('Read-Only'), value: 'ro' },
          ]}
        />
      </Form.Item>
    </div>
  )
}
