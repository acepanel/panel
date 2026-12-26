import {
  CloseOutlined,
  EllipsisOutlined,
  SortAscendingOutlined,
  SortDescendingOutlined,
} from '@ant-design/icons'
import { Badge, Button, Dropdown, Space } from 'antd'
import { useState } from 'react'

import Popselect from '@/components/common/Popselect'
import AppButton from '@/components/system/AppButton'
import TableToolbar from '@/components/system/TableToolbar'
import { useResponsive } from '@/hooks/useResponsive'
import {
  selectActiveSelected,
  selectActiveTab,
  selectUploadActiveCount,
  selectUploadFailedCount,
  useFileStore,
  useTaskQueueStore,
  useUploadStore,
} from '@/stores'
import { bus } from '@/utils/bus'
import { $gettext } from '@/utils/gettext'

import DownloadModal from './DownloadModal'
import { markClipboard } from './fileOps'
import { usePaste } from './hooks/usePaste'
import NewButton from './NewButton'
import TerminalModal from './TerminalModal'

interface ToolBarProps {
  onCompress: () => void
  onPermission: () => void
  onUpload: () => void
}

interface MenuItem {
  key: string
  label: string
  /** 右侧或角标显示的数量 */
  count?: number
  onClick: () => void
}

/** 没有选中项时是目录的操作，有选中项时换成对它们的操作 */
export default function ToolBar({ onCompress, onPermission, onUpload }: ToolBarProps) {
  const path = useFileStore((state) => selectActiveTab(state)!.path)
  const selected = useFileStore(selectActiveSelected)
  const grid = useFileStore((state) => state.viewType === 'grid')
  const { isMobile } = useResponsive()
  const [downloadOpen, setDownloadOpen] = useState(false)
  const [terminalOpen, setTerminalOpen] = useState(false)

  return (
    <>
      <TableToolbar
        extra={
          !isMobile && (
            <>
              <ClipboardActions path={path} />
              {/* 列表视图点表头排序 */}
              {grid && <SortSelect />}
            </>
          )
        }
      >
        {selected.length > 0 ? (
          <SelectionActions
            selected={selected}
            onCompress={onCompress}
            onPermission={onPermission}
          />
        ) : (
          <DirectoryActions
            path={path}
            onUpload={onUpload}
            onDownload={() => setDownloadOpen(true)}
            onTerminal={() => setTerminalOpen(true)}
          />
        )}
      </TableToolbar>
      <DownloadModal open={downloadOpen} onOpenChange={setDownloadOpen} path={path} />
      <TerminalModal open={terminalOpen} onOpenChange={setTerminalOpen} path={path} />
    </>
  )
}

interface DirectoryActionsProps {
  path: string
  onUpload: () => void
  onDownload: () => void
  onTerminal: () => void
}

function DirectoryActions({ path, onUpload, onDownload, onTerminal }: DirectoryActionsProps) {
  const { isMobile } = useResponsive()
  const uploading = useUploadStore(selectUploadActiveCount)
  const uploadFailed = useUploadStore(selectUploadFailedCount)
  const taskCount = useTaskQueueStore(({ tasks }) => tasks.length)

  const others: MenuItem[] = [
    { key: 'download', label: $gettext('Remote Download'), onClick: onDownload },
    { key: 'terminal', label: $gettext('Terminal'), onClick: onTerminal },
    ...(taskCount > 0
      ? [
          {
            key: 'tasks',
            label: $gettext('Task Queue'),
            count: taskCount,
            onClick: () => useTaskQueueStore.getState().open(),
          },
        ]
      : []),
  ]

  return (
    <>
      <NewButton type="primary" />
      <Badge
        count={uploading || uploadFailed}
        color={uploading ? undefined : 'red'}
        overflowCount={99}
      >
        <Button onClick={onUpload}>{$gettext('Upload')}</Button>
      </Badge>
      {isMobile ? (
        <>
          <ClipboardActions path={path} />
          <MobileMenu items={others} />
        </>
      ) : (
        others.map(({ key, label, count, onClick }) => (
          <Badge key={key} count={count} overflowCount={99}>
            <Button onClick={onClick}>{label}</Button>
          </Badge>
        ))
      )}
    </>
  )
}

/** 手机上收起不常用的操作、显示选项与排序 */
function MobileMenu({ items }: { items: MenuItem[] }) {
  const { id: tabId, history, historyCursor } = useFileStore(selectActiveTab)!
  const showHidden = useFileStore((state) => state.showHidden)
  const grid = useFileStore((state) => state.viewType === 'grid')
  const sortKey = useFileStore((state) => state.sortKey)
  const { historyForward, toggleShowHidden, toggleViewType, createTab, setSort } =
    useFileStore.getState()

  return (
    <Dropdown
      trigger={['click']}
      menu={{
        items: [
          ...items.map(({ count, ...item }) => ({ ...item, extra: count })),
          { type: 'divider' },
          {
            key: 'forward',
            label: $gettext('Forward'),
            disabled: historyCursor === history.length - 1,
            onClick: () => historyForward(tabId),
          },
          { key: 'tab', label: $gettext('New Tab'), onClick: () => createTab() },
          {
            key: 'hidden',
            label: showHidden ? $gettext('Hide hidden files') : $gettext('Show hidden files'),
            onClick: toggleShowHidden,
          },
          {
            key: 'view',
            label: grid ? $gettext('Switch to list view') : $gettext('Switch to grid view'),
            onClick: toggleViewType,
          },
          {
            type: 'group',
            label: $gettext('Sort'),
            children: sortOptions().map(({ label, value }) => ({
              key: value,
              label,
              extra: value === sortKey && <SortOrderIcon />,
              onClick: () => setSort(value),
            })),
          },
        ],
      }}
    >
      <Button icon={<EllipsisOutlined />} aria-label={$gettext('More')} />
    </Dropdown>
  )
}

/** 复制或移动标记的项目，粘贴到当前目录 */
function ClipboardActions({ path }: { path: string }) {
  const count = useFileStore(({ clipboard }) => clipboard.marked.length)
  const { pasting, handlePaste } = usePaste()
  if (count === 0) return null

  return (
    <Space.Compact>
      <AppButton loading={pasting} onClick={() => handlePaste(path)}>
        {`${$gettext('Paste')} (${count})`}
      </AppButton>
      <Button
        icon={<CloseOutlined />}
        title={$gettext('Cancel')}
        disabled={pasting}
        onClick={() => useFileStore.getState().clearClipboard()}
      />
    </Space.Compact>
  )
}

const sortOptions = () => [
  { label: $gettext('Name'), value: 'name' },
  { label: $gettext('Size'), value: 'size' },
  { label: $gettext('Modification Time'), value: 'modify' },
]

function SortOrderIcon() {
  const desc = useFileStore((state) => state.sortOrder === 'desc')
  return desc ? <SortDescendingOutlined /> : <SortAscendingOutlined />
}

function SortSelect() {
  const sortKey = useFileStore((state) => state.sortKey)
  const options = sortOptions()

  return (
    <Popselect options={options} value={sortKey} onChange={useFileStore.getState().setSort}>
      <Button icon={<SortOrderIcon />}>
        {options.find(({ value }) => value === sortKey)?.label ?? $gettext('Sort')}
      </Button>
    </Popselect>
  )
}

interface SelectionActionsProps {
  selected: string[]
  onCompress: () => void
  onPermission: () => void
}

function SelectionActions({ selected, onCompress, onPermission }: SelectionActionsProps) {
  const { isMobile } = useResponsive()
  const { activeTabId, setSelected } = useFileStore.getState()

  const more = [
    { key: 'compress', label: $gettext('Compress'), onClick: onCompress },
    { key: 'permission', label: $gettext('Permission'), onClick: onPermission },
  ]

  return (
    <>
      <Button
        type="text"
        icon={<CloseOutlined />}
        title={$gettext('Deselect')}
        className="ps-2"
        onClick={() => setSelected(activeTabId, [])}
      >
        {isMobile
          ? selected.length
          : $gettext('%{count} item(s) selected', { count: selected.length })}
      </Button>
      <Button onClick={() => markClipboard(selected, 'copy')}>{$gettext('Copy')}</Button>
      <Button onClick={() => markClipboard(selected, 'move')}>{$gettext('Move')}</Button>
      {!isMobile &&
        more.map(({ key, label, onClick }) => (
          <Button key={key} onClick={onClick}>
            {label}
          </Button>
        ))}
      {/* 由列表弹出确认，与右键菜单、快捷键一致 */}
      <Button danger onClick={() => bus.emit('file:delete')}>
        {$gettext('Delete')}
      </Button>
      {isMobile && (
        <Dropdown trigger={['click']} menu={{ items: more }}>
          <Button icon={<EllipsisOutlined />} aria-label={$gettext('More')} />
        </Dropdown>
      )}
    </>
  )
}
