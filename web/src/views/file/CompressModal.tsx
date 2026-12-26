import { useLocalStorageState } from 'ahooks'
import { Flex, Form, Input, Select, Space, Tag, Typography } from 'antd'
import { useState } from 'react'

import api from '@/api/panel/file'
import AppModal from '@/components/system/AppModal'
import ModalFooter from '@/components/system/ModalFooter'
import { selectActiveSelected, useFileStore } from '@/stores'
import { generateRandomString } from '@/utils/common'
import { getFilename } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { notifyTaskSubmitted } from '@/utils/task'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  path: string
}

export default function CompressModal({ open, onOpenChange, path }: Props) {
  return (
    <AppModal open={open} onOpenChange={onOpenChange} size="sm" title={$gettext('Compress')}>
      <CompressForm path={path} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

// 不含扩展名，根目录单独处理，避免出现 //xxx
function generateName(path: string, paths: string[]) {
  const suffix = generateRandomString(6)
  if (paths.length === 1) return `${paths[0]}-${suffix}`
  if (path === '/') return `/${suffix}`
  return `${path}/${getFilename(path)}-${suffix}`
}

interface CompressFormProps {
  path: string
  onClose: () => void
}

function CompressForm({ path, onClose }: CompressFormProps) {
  const [form] = Form.useForm<{ file: string; format: string }>()
  // 格式沿用上次的选择
  const [lastFormat, setLastFormat] = useLocalStorageState('compress-format', {
    defaultValue: '.zip',
  })
  // 取打开时的选中项，移除不影响列表
  const [paths, setPaths] = useState(() => selectActiveSelected(useFileStore.getState()))
  const [initial] = useState(() => ({
    file: generateName(path, paths),
    format: paths.length > 1 && lastFormat === '.gz' ? '.zip' : lastFormat,
  }))

  // 搜索子目录时可能是多级相对路径
  const relative = (item: string) => item.slice(path.length).replace(/^\//, '')

  const handleArchive = async () => {
    const { file, format } = form.getFieldsValue()
    const task = await api.compress(path, paths.map(relative), file + format)
    const { activeTabId, setSelected } = useFileStore.getState()
    onClose()
    setSelected(activeTabId, [])
    notifyTaskSubmitted(task)
  }

  return (
    <Form form={form} layout="vertical" initialValues={initial}>
      <Form.Item
        label={
          <Flex gap="small">
            {$gettext('Files to compress')}
            <Typography.Text type="secondary">({paths.length})</Typography.Text>
          </Flex>
        }
      >
        <div className="max-h-32 cus-scroll-y rounded-md border border-border-default p-2">
          <Flex wrap align="center" gap="small">
            {paths.map((item) => (
              <Tag
                key={item}
                title={item}
                closable={paths.length > 1}
                className="inline-flex max-w-full items-center"
                onClose={() => setPaths(paths.filter((path) => path !== item))}
              >
                <span className="truncate">{relative(item)}</span>
              </Tag>
            ))}
          </Flex>
        </div>
      </Form.Item>
      <Form.Item label={$gettext('Compress to')}>
        <Space.Compact block>
          <Form.Item name="file" noStyle rules={[{ required: true }]}>
            {/* 只选中文件名，保留目录 */}
            <Input
              onFocus={({ target }) =>
                target.setSelectionRange(target.value.lastIndexOf('/') + 1, target.value.length)
              }
            />
          </Form.Item>
          <Form.Item name="format" noStyle>
            <Select
              className="w-28 shrink-0"
              onChange={setLastFormat}
              options={[
                { label: '.zip', value: '.zip' },
                // gzip 仅支持压缩单个文件
                { label: '.gz', value: '.gz', disabled: paths.length > 1 },
                { label: '.tar', value: '.tar' },
                { label: '.tar.gz', value: '.tar.gz' },
                { label: '.tgz', value: '.tgz' },
                { label: '.tar.bz2', value: '.tar.bz2' },
                { label: '.tar.xz', value: '.tar.xz' },
                { label: '.tar.zst', value: '.tar.zst' },
                { label: '.7z', value: '.7z' },
              ]}
            />
          </Form.Item>
        </Space.Compact>
      </Form.Item>
      <ModalFooter okText={$gettext('Compress')} onOk={handleArchive} onCancel={onClose} />
    </Form>
  )
}
