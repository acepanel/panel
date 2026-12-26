import { DragDropProvider, KeyboardSensor, PointerSensor, type DragEndEvent } from '@dnd-kit/react'
import { isSortable, useSortable } from '@dnd-kit/react/sortable'
import { Badge, Dropdown, type MenuProps } from 'antd'
import clsx from 'clsx'
import { cloneElement, type ReactElement, type Ref } from 'react'
import { useShallow } from 'zustand/react/shallow'

import SessionTabs from '@/components/system/SessionTabs'
import { useEditorStore } from '@/stores'
import { getFilename } from '@/utils/file'
import { $gettext } from '@/utils/gettext'

import { confirmUnsaved } from './editorOps'

// 触屏上长按打开菜单，不触发拖动排序
const sensors = [
  PointerSensor.configure({
    preventActivation: (event, source) =>
      event.pointerType === 'touch' || !!PointerSensor.defaults.preventActivation?.(event, source),
  }),
  KeyboardSensor,
]

function TabLabel({ path }: { path: string }) {
  const modified = useEditorStore(({ tabs }) => tabs.find((tab) => tab.path === path)?.modified)

  return (
    <span className="flex items-center gap-1 select-none" title={path}>
      <span className={clsx('max-w-40 truncate', modified && 'italic')}>{getFilename(path)}</span>
      {modified && <Badge status="warning" />}
    </span>
  )
}

interface SortableTabProps {
  node: ReactElement
  index: number
  menu: MenuProps
}

function SortableTab({ node, index, menu }: SortableTabProps) {
  const { ref } = useSortable({ id: node.key!, index })
  return (
    <Dropdown trigger={['contextMenu']} menu={menu}>
      {cloneElement(node as ReactElement<{ ref: Ref<Element> }>, { ref })}
    </Dropdown>
  )
}

export default function EditorTabs() {
  const paths = useEditorStore(useShallow((state) => state.tabs.map((tab) => tab.path)))
  const activeTabPath = useEditorStore((state) => state.activeTabPath)
  const { switchTab, closeTab, closeOtherTabs, closeAllTabs, closeSavedTabs, reorderTabs } =
    useEditorStore.getState()

  const handleClose = async (path: string) => {
    const content = $gettext('This file has unsaved changes. Are you sure you want to close it?')
    if (await confirmUnsaved([path], content)) closeTab(path)
  }

  const handleCloseOthers = async (path: string) => {
    if (await confirmUnsaved(paths.filter((item) => item !== path))) closeOtherTabs(path)
  }

  const handleCloseAll = async () => {
    if (await confirmUnsaved()) closeAllTabs()
  }

  const handleDragEnd = ({ operation: { source }, canceled }: DragEndEvent) => {
    if (canceled || !isSortable(source) || source.initialIndex === source.index) return
    reorderTabs(source.initialIndex, source.index)
  }

  const menuOf = (path: string): MenuProps => ({
    items: [
      { key: 'close', label: $gettext('Close'), onClick: () => handleClose(path) },
      {
        key: 'closeOthers',
        label: $gettext('Close Others'),
        onClick: () => handleCloseOthers(path),
      },
      { key: 'closeAll', label: $gettext('Close All'), onClick: handleCloseAll },
      { key: 'closeSaved', label: $gettext('Close Saved'), onClick: closeSavedTabs },
    ],
  })

  return (
    <DragDropProvider sensors={sensors} onDragEnd={handleDragEnd}>
      <SessionTabs
        hideAdd
        className="p-1"
        activeKey={activeTabPath ?? undefined}
        items={paths.map((path) => ({ key: path, label: <TabLabel path={path} /> }))}
        onChange={switchTab}
        onEdit={(path) => handleClose(path as string)}
        renderTabBar={(props, DefaultTabBar) => (
          <DefaultTabBar {...props}>
            {(node) => (
              <SortableTab
                key={node.key}
                node={node}
                index={paths.indexOf(node.key!)}
                menu={menuOf(node.key!)}
              />
            )}
          </DefaultTabBar>
        )}
      />
    </DragDropProvider>
  )
}
