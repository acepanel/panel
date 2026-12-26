import { EditOutlined } from '@ant-design/icons'
import { useSize } from 'ahooks'
import { Badge } from 'antd'
import { useOutletContext } from 'react-router'

import DraggableWindow from '@/components/common/DraggableWindow'
import { confirmUnsaved } from '@/components/file-editor/editorOps'
import FileEditorView from '@/components/file-editor/FileEditorView'
import { useRetained } from '@/hooks/useRetained'
import {
  registerBeforeClose,
  selectActiveEditorTab,
  selectUnsavedPaths,
  useEditorStore,
  useTabStore,
} from '@/stores'
import type { PageRoute } from '@/types/router'
import { dirname } from '@/utils/file'
import { $gettext } from '@/utils/gettext'

import { refreshFiles } from './fileOps'

interface EditModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  minimized: boolean
  onMinimizedChange: (minimized: boolean) => void
  /** 目录树打开时定位到它所在的目录 */
  file: string
}

const hasUnsaved = (state: Parameters<typeof selectUnsavedPaths>[0]) =>
  selectUnsavedPaths(state).length > 0

/** 有未保存的文件时固定页面，切到别处也不丢失，保存后还原 */
function pinWhileUnsaved(path: string) {
  let pinned = false
  const pin = (next: boolean) => {
    pinned = next
    useTabStore.getState().pinTab(path, next)
  }
  return useEditorStore.subscribe((state) => {
    const unsaved = hasUnsaved(state)
    if (unsaved === pinned) return
    const kept = useTabStore.getState().tabs.some((tab) => tab.path === path && tab.keepAlive)
    if (!unsaved || !kept) pin(unsaved)
  })
}

export default function EditModal({
  open,
  onOpenChange,
  minimized,
  onMinimizedChange,
  file,
}: EditModalProps) {
  const { path } = useOutletContext<PageRoute>()
  const viewport = useSize(document.documentElement)!
  const width = Math.min(1400, viewport.width * 0.9)
  const height = Math.min(900, viewport.height * 0.85)
  const unsaved = useEditorStore(hasUnsaved)
  const name = useEditorStore((state) => selectActiveEditorTab(state)?.name)

  useRetained(() => registerBeforeClose(path, () => confirmUnsaved()))
  useRetained(() => pinWhileUnsaved(path))

  return (
    <DraggableWindow
      open={open}
      onOpenChange={(value) => {
        onOpenChange(value)
        // 列表重新可见时同步保存后的大小和修改时间
        if (!value) void refreshFiles()
      }}
      minimized={minimized}
      onMinimizedChange={(value) => {
        onMinimizedChange(value)
        if (value) void refreshFiles()
      }}
      title={[$gettext('File Editor'), name].filter(Boolean).join(' - ')}
      icon={
        <Badge dot={unsaved} color="var(--ant-color-warning)">
          <EditOutlined />
        </Badge>
      }
      defaultWidth={width}
      defaultHeight={height}
      minWidth={Math.min(600, width)}
      minHeight={Math.min(400, height)}
      beforeClose={() => confirmUnsaved()}
      minimizeOnOverlay={false}
    >
      <FileEditorView initialPath={dirname(file)} active={!minimized} />
    </DraggableWindow>
  )
}
