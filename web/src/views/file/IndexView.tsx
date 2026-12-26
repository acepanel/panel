import { CloudUploadOutlined } from '@ant-design/icons'
import { Fragment, useRef, useState } from 'react'

import { openInEditor } from '@/components/file-editor/editorOps'
import PageContainer from '@/components/system/PageContainer'
import SessionTabs from '@/components/system/SessionTabs'
import { useBus } from '@/hooks/useBus'
import { selectActiveTab, useEditorStore, useFileStore, useUploadStore } from '@/stores'
import { $gettext } from '@/utils/gettext'

import CompressModal from './CompressModal'
import EditModal from './EditModal'
import { useFileDrop } from './hooks/useFileDrop'
import ListView from './ListView'
import PathInput from './PathInput'
import PermissionModal from './PermissionModal'
import TaskQueueWindow from './TaskQueueWindow'
import ToolBar from './ToolBar'
import UploadModal from './UploadModal'

export default function IndexView() {
  const activeTabId = useFileStore((state) => state.activeTabId)
  const path = useFileStore((state) => selectActiveTab(state)!.path)
  const [compressOpen, setCompressOpen] = useState(false)
  const [permissionOpen, setPermissionOpen] = useState(false)
  const [uploadOpen, setUploadOpen] = useState(false)
  // 编辑器跨目录标签共享，切换目录标签不影响未保存的内容
  const [editorOpen, setEditorOpen] = useState(false)
  const [editorMinimized, setEditorMinimized] = useState(false)
  const [editorFile, setEditorFile] = useState('')
  const pageRef = useRef<HTMLDivElement>(null)
  const dragging = useFileDrop(pageRef, (files) => {
    useUploadStore.getState().add(files, path)
    setUploadOpen(true)
  })

  useBus('file:edit', async (file) => {
    setEditorFile(file)
    setEditorMinimized(false)
    setEditorOpen(true)
    const loaded = await openInEditor(file)
    // 读取失败时不留下空窗口
    if (!loaded && useEditorStore.getState().tabs.length === 0) setEditorOpen(false)
  })

  const openers = {
    onCompress: () => setCompressOpen(true),
    onPermission: () => setPermissionOpen(true),
    onUpload: () => setUploadOpen(true),
  }

  return (
    <>
      <div ref={pageRef} className="relative flex min-h-0 flex-1 flex-col">
        <PageContainer flex>
          <DirectoryTabs />
          {/* 切换标签后各部分的状态重新开始 */}
          <Fragment key={activeTabId}>
            <PathInput />
            <ToolBar {...openers} />
            <ListView {...openers} />
          </Fragment>
        </PageContainer>
        {dragging && (
          <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-overlay text-lg text-white">
            <CloudUploadOutlined className="text-[4rem]" />
            {$gettext('Drop files to upload')}
          </div>
        )}
      </div>
      <CompressModal open={compressOpen} onOpenChange={setCompressOpen} path={path} />
      <PermissionModal open={permissionOpen} onOpenChange={setPermissionOpen} />
      <UploadModal open={uploadOpen} onOpenChange={setUploadOpen} path={path} />
      <EditModal
        open={editorOpen}
        onOpenChange={setEditorOpen}
        minimized={editorMinimized}
        onMinimizedChange={setEditorMinimized}
        file={editorFile}
      />
      <TaskQueueWindow />
    </>
  )
}

/** 目录标签页 */
function DirectoryTabs() {
  const tabs = useFileStore((state) => state.tabs)
  const activeTabId = useFileStore((state) => state.activeTabId)
  const { switchTab, createTab, closeTab } = useFileStore.getState()
  // 只有一个时不占一行，新建按钮在路径右侧
  if (tabs.length === 1) return null

  return (
    <SessionTabs
      className="mb-3 shrink-0"
      activeKey={activeTabId}
      items={tabs.map(({ id, label, path }) => ({
        key: id,
        label: (
          <span
            title={path}
            // 按下中键会进入自动滚动
            onMouseDown={(e) => e.button === 1 && e.preventDefault()}
            onAuxClick={(e) => e.button === 1 && closeTab(id)}
          >
            {label}
          </span>
        ),
      }))}
      onChange={switchTab}
      onEdit={(target, action) => (action === 'add' ? createTab() : closeTab(target as string))}
    />
  )
}
