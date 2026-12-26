import { CloudUploadOutlined, FileAddOutlined, FolderAddOutlined } from '@ant-design/icons'
import { Button, Flex, Select, Typography } from 'antd'
import clsx from 'clsx'
import { useRef } from 'react'

import AppModal from '@/components/system/AppModal'
import { selectUploadActiveCount, useUploadStore } from '@/stores'
import { message } from '@/utils/feedback'
import { filesFromInput } from '@/utils/file'
import { $gettext } from '@/utils/gettext'

import ConflictModal from './ConflictModal'
import { useFileDrop } from './hooks/useFileDrop'
import UploadTable from './UploadTable'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 新添加文件的目标目录 */
  path: string
}

export default function UploadModal({ open, onOpenChange, path }: Props) {
  const conflictItems = useUploadStore((state) => state.conflictItems)
  const { resolveConflicts } = useUploadStore.getState()

  // 关闭弹窗不中断上传
  const handleOpenChange = (open: boolean) => {
    onOpenChange(open)
    if (!open && selectUploadActiveCount(useUploadStore.getState()) > 0) {
      message.info($gettext('Uploads will continue in the background'))
    }
  }

  return (
    <>
      <AppModal
        open={open}
        onOpenChange={handleOpenChange}
        // 收起动画结束后再清理，避免内容跳动
        afterClose={() => useUploadStore.getState().clearFinished()}
        size="lg"
        title={$gettext('Upload to %{path}', { path })}
      >
        <UploadQueue path={path} onClose={() => handleOpenChange(false)} />
      </AppModal>
      <ConflictModal items={conflictItems} onResolve={resolveConflicts} />
    </>
  )
}

function UploadQueue({ path, onClose }: { path: string; onClose: () => void }) {
  const items = useUploadStore((state) => state.items)
  const conflictPolicy = useUploadStore((state) => state.conflictPolicy)
  const { add, setConflictPolicy } = useUploadStore.getState()
  const inputRef = useRef<HTMLInputElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const dragging = useFileDrop(bodyRef, (files) => add(files, path))

  const openFileDialog = (directory = false) => {
    const input = inputRef.current!
    input.webkitdirectory = directory
    input.click()
  }

  return (
    <div ref={bodyRef} className="relative">
      <input
        ref={inputRef}
        hidden
        multiple
        type="file"
        onChange={(e) => {
          const files = filesFromInput(e.target.files)
          if (files.length > 0) add(files, path)
          // 清空后才能再次选择同一文件
          e.target.value = ''
        }}
      />
      <Flex vertical gap="medium">
        <Flex wrap align="center" gap="small">
          <Button icon={<FileAddOutlined />} onClick={() => openFileDialog()}>
            {$gettext('Add Files')}
          </Button>
          <Button icon={<FolderAddOutlined />} onClick={() => openFileDialog(true)}>
            {$gettext('Add Folder')}
          </Button>
          <Select
            className="ms-auto max-md:w-full"
            popupMatchSelectWidth={false}
            prefix={<span className="text-text-secondary">{$gettext('If file exists')}</span>}
            value={conflictPolicy}
            onChange={setConflictPolicy}
            options={[
              { label: $gettext('Ask'), value: 'ask' },
              { label: $gettext('Skip'), value: 'skip' },
              { label: $gettext('Rename'), value: 'rename' },
              { label: $gettext('Overwrite'), value: 'overwrite' },
            ]}
          />
        </Flex>
        {items.length > 0 ? (
          <UploadTable items={items} onClose={onClose} />
        ) : (
          <div
            className={clsx(
              'flex h-60 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border border-dashed px-4 text-center transition-colors hover:border-brand',
              dragging
                ? 'border-brand bg-brand-subtle'
                : 'border-border-strong bg-[var(--ant-color-fill-quaternary)]',
            )}
            onClick={() => openFileDialog()}
          >
            <CloudUploadOutlined className="mb-2 text-[2.5rem] text-brand" />
            <div className="text-lg">
              {$gettext('Drag files or folders here, or click to select files')}
            </div>
            <Typography.Text type="secondary">
              {$gettext('Large files are uploaded in chunks and can be paused and resumed')}
            </Typography.Text>
          </div>
        )}
      </Flex>
      {dragging && items.length > 0 && (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-brand bg-bg-elevated opacity-95">
          <CloudUploadOutlined className="text-4xl text-brand" />
          {$gettext('Drop to add to the queue')}
        </div>
      )}
    </div>
  )
}
