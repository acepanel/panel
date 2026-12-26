import { Drawer, Splitter } from 'antd'
import type { editor } from 'monaco-editor'
import { useRef, useState } from 'react'

import { usePx } from '@/design/scale'
import { useResponsive } from '@/hooks/useResponsive'
import { useEditorStore } from '@/stores'
import { dirname } from '@/utils/file'

import EditorPane from './EditorPane'
import EditorSettingsModal from './EditorSettingsModal'
import EditorStatusBar from './EditorStatusBar'
import EditorToolbar from './EditorToolbar'
import FileTree from './FileTree'
import { isUnder } from './treePath'

interface FileEditorViewProps {
  /** 目录树的初始根目录 */
  initialPath: string
  /** 为 false 时停用快捷键 */
  active: boolean
}

export default function FileEditorView({ initialPath, active }: FileEditorViewProps) {
  const { isMobile } = useResponsive()
  const px = usePx()
  const editorRef = useRef<editor.IStandaloneCodeEditor>(null)
  const [rootPath, setRootPath] = useState(initialPath)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [treeOpen, setTreeOpen] = useState(false)
  const [treeWidth, setTreeWidth] = useState(px(250))

  // 切换到根目录以外的文件时，目录树跟过去
  const activeTabPath = useEditorStore((state) => state.activeTabPath)
  const [followedPath, setFollowedPath] = useState(activeTabPath)
  if (activeTabPath !== followedPath) {
    setFollowedPath(activeTabPath)
    if (activeTabPath && !isUnder(activeTabPath, rootPath)) setRootPath(dirname(activeTabPath))
  }

  // 跳转行号须先聚焦编辑器
  const handleAction = (id: string) => {
    editorRef.current?.focus()
    void editorRef.current?.getAction(id)?.run()
  }

  const fileTree = (
    <FileTree
      rootPath={rootPath}
      onRootPathChange={setRootPath}
      onOpen={() => setTreeOpen(false)}
    />
  )

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <EditorToolbar
        active={active}
        onAction={handleAction}
        onSettings={() => setSettingsOpen(true)}
        onTree={() => setTreeOpen(true)}
      />
      {/* 手机上仍用 Splitter，否则跨断点时编辑器会重建 */}
      <Splitter
        className="min-h-0 flex-1"
        classNames={isMobile ? { dragger: 'hidden' } : undefined}
        onResize={([width]) => setTreeWidth(width!)}
      >
        <Splitter.Panel
          className="overflow-hidden"
          size={isMobile ? 0 : treeWidth}
          min={isMobile ? 0 : px(200)}
          max="80%"
          resizable={!isMobile}
          collapsible={!isMobile && { end: true, showCollapsibleIcon: true }}
        >
          {!isMobile && fileTree}
        </Splitter.Panel>
        <Splitter.Panel className="flex flex-col overflow-hidden">
          <EditorPane ref={editorRef} active={active} />
          <EditorStatusBar />
        </Splitter.Panel>
      </Splitter>
      <Drawer
        placement="left"
        size={px(300)}
        open={isMobile && treeOpen}
        closable={false}
        classNames={{ body: 'bg-bg-elevated p-0' }}
        onClose={() => setTreeOpen(false)}
      >
        {fileTree}
      </Drawer>
      <EditorSettingsModal open={settingsOpen} onOpenChange={setSettingsOpen} />
    </div>
  )
}
