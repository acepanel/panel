import { useMemoizedFn } from 'ahooks'
import { Button, Empty, Flex, Pagination, Spin } from 'antd'
import clsx from 'clsx'
import { useRef, useState, type MouseEvent } from 'react'
import { useShallow } from 'zustand/react/shallow'

import ContextMenu from '@/components/common/ContextMenu'
import AppButton from '@/components/system/AppButton'
import { useAsyncPending } from '@/hooks/useAsyncPending'
import { useBus } from '@/hooks/useBus'
import { selectActiveTab, useFileStore } from '@/stores'
import { bus } from '@/utils/bus'
import { copyText } from '@/utils/clipboard'
import { dirname, isCompress, isImage } from '@/utils/file'
import { $gettext } from '@/utils/gettext'

import { confirmDeleteFiles, confirmProtect, confirmRename } from './confirms'
import ConflictModal from './ConflictModal'
import FileItem, { CreateItem, ListHeader } from './FileItem'
import { markClipboard, toggleFavorite } from './fileOps'
import { isBlankArea } from './hooks/useBoxSelection'
import { useFileList } from './hooks/useFileList'
import { useInlineEdit } from './hooks/useInlineEdit'
import { useLongPress } from './hooks/useLongPress'
import { usePaste, usePasteConflicts } from './hooks/usePaste'
import { useSelection } from './hooks/useSelection'
import { useShortcuts } from './hooks/useShortcuts'
import {
  getBatchActions,
  getBlankActions,
  getItemActions,
  toMenuItems,
  type ActionKey,
} from './itemActions'
import ItemDialogs, { type DialogName, type ItemDialog } from './ItemDialogs'
import NewButton from './NewButton'
import type { FileInfo } from './types'

interface ListViewProps {
  onCompress: () => void
  onPermission: () => void
  onUpload: () => void
}

const pathsOf = (items: FileInfo[]) => items.map(({ full }) => full)

/** 目标所在的行 */
const rowOf = (target: EventTarget) => (target as Element).closest<HTMLElement>('[data-path]')

export default function ListView({ onCompress, onPermission, onUpload }: ListViewProps) {
  const { id: tabId, path, keyword } = useFileStore(selectActiveTab)!
  const { viewType, sortKey, sortOrder, clipboard, favorites } = useFileStore(
    useShallow((state) => ({
      viewType: state.viewType,
      sortKey: state.sortKey,
      sortOrder: state.sortOrder,
      clipboard: state.clipboard,
      favorites: state.favorites,
    })),
  )
  const { updateTabPath, setSort, createTab, closeTab } = useFileStore.getState()
  const { pasting, handlePaste } = usePaste()
  const conflictProps = usePasteConflicts()
  const edit = useInlineEdit(path)
  // 没有触发按钮的请求用列表遮罩反馈
  const [acting, runMasked] = useAsyncPending()
  /** 没有目标时是空白处的菜单 */
  const [menu, setMenu] = useState<{ x: number; y: number; height?: number; targets: FileInfo[] }>()
  const [dialog, setDialog] = useState<ItemDialog>()
  const grid = viewType === 'grid'

  const list = useFileList()
  const { items, paths, loading, error, isProtected } = list
  const { container, box, handleMouseDown, selected, selectedSet, select, ...selection } =
    useSelection(paths)

  const pasteable = clipboard.marked.length > 0
  const cutSet = new Set(
    clipboard.markedType === 'move' ? clipboard.marked.map(({ source }) => source) : [],
  )

  const getSelectedItems = () => items.filter(({ full }) => selectedSet.has(full))

  const openDialog = (name: DialogName, item: FileInfo) => setDialog({ name, item, open: true })

  const openItem = (item: FileInfo) => {
    if (item.dir) updateTabPath(tabId, item.full)
    else if (isImage(item.name)) openDialog('preview', item)
    else if (isCompress(item.name)) openDialog('uncompress', item)
    else bus.emit('file:edit', item.full)
  }

  const handleRename = async (item: FileInfo) => {
    if (await confirmRename(item)) edit.startRename(item.full)
  }

  useBus('file:inline-create', edit.startCreate)
  useBus('file:delete', () => void confirmDeleteFiles(getSelectedItems()))

  const copyPath = ({ full }: FileInfo) => copyText(full)

  /** 发请求的动作返回 Promise，用于显示加载态，有确认框的由确认框显示 */
  const handleAction = (key: ActionKey, targets: FileInfo[]) => {
    // 空白处的菜单没有目标，其动作也不取 item
    const item = targets[0]!
    switch (key) {
      case 'paste':
        return handlePaste(path)
      case 'favorite':
        return toggleFavorite(item.full)
      case 'new-file':
      case 'new-folder':
        edit.startCreate(key === 'new-folder')
        break
      case 'upload':
        onUpload()
        break
      case 'open':
        openItem(item)
        break
      case 'copy':
      case 'move':
        markClipboard(pathsOf(targets), key)
        break
      case 'permission':
        select(pathsOf(targets))
        onPermission()
        break
      case 'compress':
        select(pathsOf(targets))
        onCompress()
        break
      case 'download':
        window.open(`/api/file/download?path=${encodeURIComponent(item.full)}`)
        break
      case 'share':
      case 'terminal':
      case 'properties':
        openDialog(key, item)
        break
      case 'copy-path':
        void copyPath(item)
        break
      case 'rename':
        void handleRename(item)
        break
      case 'protect':
        void confirmProtect(item, !isProtected(item))
        break
      case 'delete':
        void confirmDeleteFiles(targets)
    }
  }

  /** 上一击选中的项，已打开时为空 */
  const clicked = useRef('')
  const touching = useRef(false)

  // 单击名称或双击整行打开，触屏上单击整行打开
  const handleItemClick = useMemoizedFn((item: FileInfo, event: MouseEvent) => {
    const repeated = event.detail > 1
    // 首击已打开的双击，第二击会落在新目录的行上
    if (repeated && !clicked.current) return
    const selecting = event.ctrlKey || event.metaKey || event.shiftKey
    const onName = !!(event.target as Element).closest('[data-open]')
    const double = repeated && clicked.current === item.full
    const opening = !selecting && (onName || touching.current || double)
    clicked.current = opening ? '' : item.full

    if (opening) {
      openItem(item)
    } else if (event.ctrlKey || event.metaKey) {
      selection.toggle(item.full)
    } else if (event.shiftKey && selected.length > 0) {
      selection.selectTo(item.full)
    } else {
      selection.selectOne(item.full)
    }
  })

  // 中键点目录名，在新标签页打开
  const handleAuxClick = (event: MouseEvent) => {
    const full = event.button === 1 && dirUnder(event.target)
    if (full) createTab(full)
  }

  const dirUnder = (target: EventTarget) => {
    const full = (target as Element).closest('[data-open]') && rowOf(target)?.dataset.path
    return items.find((item) => item.dir && item.full === full)?.full
  }

  const openItemMenu = (item: FileInfo, x: number, y: number) => {
    if (!selectedSet.has(item.full)) selection.selectOne(item.full)
    setMenu({ x, y, targets: selectedSet.has(item.full) ? getSelectedItems() : [item] })
  }

  const openBlankMenu = (x: number, y: number) => {
    select([])
    setMenu({ x, y, targets: [] })
  }

  const longPress = useLongPress(({ target, x, y }) => {
    const full = rowOf(target)?.dataset.path
    const item = items.find((item) => item.full === full)
    if (item) openItemMenu(item, x, y)
    else if (!target.closest('[data-no-select]')) openBlankMenu(x, y)
  })

  const handleItemContextMenu = useMemoizedFn((item: FileInfo, event: MouseEvent) => {
    event.preventDefault()
    openItemMenu(item, event.clientX, event.clientY)
  })

  const handleContextMenu = (event: MouseEvent<HTMLDivElement>) => {
    longPress.cancel()
    if (!isBlankArea(event)) return
    event.preventDefault()
    openBlankMenu(event.clientX, event.clientY)
  }

  const handleToggle = useMemoizedFn(({ full }: FileInfo) => selection.toggle(full))
  const handleItemAction = useMemoizedFn((key: ActionKey, item: FileInfo) => {
    void handleAction(key, [item])
  })
  // 只作用于这一行，不改变已有的选中项
  const handleMore = useMemoizedFn((item: FileInfo, { currentTarget }: MouseEvent) => {
    const { left, top, height } = currentTarget.getBoundingClientRect()
    setMenu({ x: left, y: top, height, targets: [item] })
  })
  const handleRenameSubmit = useMemoizedFn((item: FileInfo, name: string) => {
    void edit.submitRename(item, name)
  })
  const handleRenameCancel = useMemoizedFn(edit.cancelRename)

  const getMenuItems = () => {
    const [item, ...others] = menu?.targets ?? []
    if (!item) return toMenuItems(getBlankActions(pasteable))
    if (others.length > 0) return toMenuItems(getBatchActions(pasteable))
    const marks = {
      favorite: favorites.some((favorite) => favorite.path === item.full),
      isProtected: isProtected(item),
      protectable: list.protectable,
    }
    return toMenuItems(getItemActions(item, marks, pasteable))
  }

  const handleMenuSelect = (key: string) => {
    const { targets } = menu!
    setMenu(undefined)
    if (!acting) void runMasked(() => handleAction(key as ActionKey, targets))
  }

  const [single] = selected.length === 1 ? getSelectedItems() : []
  const markSelected = (type: 'copy' | 'move') => markClipboard(pathsOf(getSelectedItems()), type)
  const columnCount = () =>
    grid ? getComputedStyle(container.current!).gridTemplateColumns.split(' ').length : 1

  useShortcuts(
    {
      ArrowUp: ({ shiftKey }) => selection.moveBy(-columnCount(), shiftKey),
      ArrowDown: ({ shiftKey }) => selection.moveBy(columnCount(), shiftKey),
      ArrowLeft: grid && (({ shiftKey }) => selection.moveBy(-1, shiftKey)),
      ArrowRight: grid && (({ shiftKey }) => selection.moveBy(1, shiftKey)),
      Home: ({ shiftKey }) => selection.moveTo(0, shiftKey),
      End: ({ shiftKey }) => selection.moveTo(paths.length - 1, shiftKey),
      Enter: !!single && (() => openItem(single)),
      F2: !!single && (() => handleRename(single)),
      Backspace: () => path !== '/' && updateTabPath(tabId, dirname(path)),
      Delete:
        selected.length > 0 &&
        !acting &&
        !pasting &&
        (() => confirmDeleteFiles(getSelectedItems())),
      Escape: () => select([]),
    },
    {
      a: () => select(paths),
      c: selected.length > 0 && (() => markSelected('copy')),
      x: selected.length > 0 && (() => markSelected('move')),
      v: pasteable && !acting && (() => runMasked(() => handlePaste(path))),
      t: () => createTab(),
      w: () => closeTab(tabId),
    },
  )

  return (
    <>
      <Spin
        spinning={loading || acting || pasting || edit.submitting}
        // 已有内容时短请求不闪遮罩
        delay={items.length > 0 ? 300 : 0}
        className="min-h-60 flex-1"
        classNames={{ container: 'h-full' }}
      >
        <div
          // 换目录、翻页、切换视图后回到顶部
          key={`${viewType}:${list.listKey}`}
          ref={container}
          // 新目录载入前显示的仍是旧列表
          inert={list.outdated}
          className={clsx(
            'relative h-full overflow-auto select-none',
            grid
              ? 'grid grid-cols-[repeat(auto-fill,minmax(6.25rem,1fr))] content-start gap-4 py-1'
              : 'rounded-lg border border-border-default',
          )}
          onPointerDown={(e) => (touching.current = e.pointerType === 'touch')}
          onMouseDown={(e) => {
            // 按下中键会进入自动滚动
            if (e.button === 1 && dirUnder(e.target)) e.preventDefault()
            handleMouseDown(e)
          }}
          onAuxClick={handleAuxClick}
          onContextMenu={handleContextMenu}
          {...longPress.listeners}
        >
          <div className={grid ? 'contents' : 'md:min-w-240'}>
            {!grid && (
              <ListHeader
                checked={items.length > 0 && selected.length === items.length}
                indeterminate={selected.length > 0 && selected.length < items.length}
                onToggleAll={() => select(selected.length === items.length ? [] : paths)}
                sortKey={sortKey}
                sortOrder={sortOrder}
                onSort={setSort}
              />
            )}
            {edit.creating && (
              <CreateItem
                key={edit.creating}
                grid={grid}
                dir={edit.creating === 'folder'}
                pending={edit.submitting}
                onSubmit={(name) => void edit.submitCreate(name)}
                onCancel={edit.cancelCreate}
              />
            )}
            {items.map((item) => (
              <FileItem
                key={item.full}
                item={item}
                folder={list.folderOf(item)}
                grid={grid}
                selected={selectedSet.has(item.full)}
                cut={cutSet.has(item.full)}
                isProtected={isProtected(item)}
                shared={list.isShared(item)}
                renaming={edit.renaming === item.full}
                pending={edit.renaming === item.full && edit.submitting}
                onClick={handleItemClick}
                onContextMenu={handleItemContextMenu}
                onToggle={handleToggle}
                onAction={handleItemAction}
                onMore={handleMore}
                onRename={handleRenameSubmit}
                onRenameCancel={handleRenameCancel}
              />
            ))}
          </div>
          {items.length === 0 && !loading && (
            <Empty
              className="col-span-full py-10"
              description={error?.message ?? (keyword ? $gettext('No data') : $gettext('No files'))}
            >
              {error ? (
                <AppButton onClick={() => list.refresh()}>{$gettext('Retry')}</AppButton>
              ) : (
                !keyword && (
                  <Flex justify="center" gap="small">
                    <Button onClick={onUpload}>{$gettext('Upload')}</Button>
                    <NewButton />
                  </Flex>
                )
              )}
            </Empty>
          )}
          <div
            ref={box}
            className="pointer-events-none absolute top-0 left-0 z-20 hidden border border-brand/50 bg-brand/5"
          />
        </div>
      </Spin>
      <Flex wrap justify="space-between" align="center" gap="small" className="mt-4">
        {/* 桌面的总数由分页显示 */}
        <span className="text-text-secondary md:hidden">
          {$gettext('%{count} item(s)', { count: list.total })}
        </span>
        <Pagination {...list.pagination} className="ms-auto" />
      </Flex>
      <ContextMenu
        point={menu ?? null}
        items={getMenuItems()}
        onSelect={handleMenuSelect}
        onClose={() => setMenu(undefined)}
      />
      <ConflictModal {...conflictProps} />
      <ItemDialogs
        dialog={dialog}
        onClose={() => setDialog((prev) => prev && { ...prev, open: false })}
        path={path}
      />
    </>
  )
}
