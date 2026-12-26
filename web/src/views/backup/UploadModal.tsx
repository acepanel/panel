import { CloudUploadOutlined, ReloadOutlined } from '@ant-design/icons'
import { Button, Flex, Typography, Upload, type UploadProps } from 'antd'
import { useRef, useState } from 'react'

import backup from '@/api/panel/backup'
import AppModal from '@/components/system/AppModal'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import { backupListKey } from './backups'

interface UploadModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  type: string
}

export default function UploadModal({ open, onOpenChange, type }: UploadModalProps) {
  return (
    <AppModal open={open} onOpenChange={onOpenChange} title={$gettext('Upload Backup')}>
      <Uploader type={type} />
    </AppModal>
  )
}

type UploadRequest = Parameters<NonNullable<UploadProps['customRequest']>>[0]

function Uploader({ type }: { type: string }) {
  const controllers = useRef(new Map<string, AbortController>())
  const requests = useRef(new Map<string, UploadRequest>())
  // 只在拖入时支持文件夹，否则点击只能选文件夹
  const [dragging, setDragging] = useState(false)

  const handleUpload = async (request: UploadRequest) => {
    const { file, onProgress, onSuccess, onError } = request
    const { uid, name } = file as File & { uid: string }
    const controller = new AbortController()
    controllers.current.set(uid, controller)
    requests.current.set(uid, request)
    onProgress?.({ percent: 0 })
    const formData = new FormData()
    formData.append('file', file)
    try {
      await backup.upload(type, formData, {
        signal: controller.signal,
        onProgress: ({ loaded, total }) =>
          onProgress?.({ percent: Math.ceil((loaded / total) * 100) }),
      })
    } catch (error) {
      onError?.(error as Error)
      return
    }
    onSuccess?.(null)
    void queryClient.invalidateQueries({ queryKey: backupListKey })
    message.success($gettext('Upload %{ filename } successfully', { filename: name }))
  }

  return (
    <div
      onDragEnter={() => setDragging(true)}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDragging(false)}
      onDrop={() => setDragging(false)}
    >
      <Upload.Dragger
        multiple
        directory={dragging}
        showUploadList={{
          extra: ({ uid, status }) =>
            status === 'error' && (
              <Button
                type="link"
                size="small"
                icon={<ReloadOutlined />}
                onClick={() => handleUpload(requests.current.get(uid)!)}
              >
                {$gettext('Retry')}
              </Button>
            ),
        }}
        customRequest={(request) => void handleUpload(request)}
        onRemove={({ uid }) => controllers.current.get(uid)?.abort()}
      >
        <Flex vertical align="center" gap="small" className="px-4">
          <CloudUploadOutlined className="text-[2.5rem] text-brand" />
          <span className="text-lg">{$gettext('Click or drag files to this area to upload')}</span>
          <Typography.Text type="secondary">
            {$gettext('For large files, it is recommended to use SFTP or other methods to upload')}
          </Typography.Text>
        </Flex>
      </Upload.Dragger>
    </div>
  )
}
