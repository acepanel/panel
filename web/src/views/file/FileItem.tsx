import {
  DownOutlined,
  EllipsisOutlined,
  LockFilled,
  SafetyCertificateFilled,
  ShareAltOutlined,
} from '@ant-design/icons'
import { useMutation } from '@tanstack/react-query'
import { Button, Checkbox, Flex, Input, Spin } from 'antd'
import clsx from 'clsx'
import { memo, useRef, type MouseEvent, type ReactNode } from 'react'

import file from '@/api/panel/file'
import FileIcon from '@/components/common/FileIcon'
import { useResponsive } from '@/hooks/useResponsive'
import { $gettext } from '@/utils/gettext'
import { isOverlayOpen } from '@/utils/overlay'

import type { ActionKey } from './itemActions'
import SortIcon from './SortIcon'
import type { FileInfo } from './types'

// 表头与各行共用列宽，多出的宽度名称占一半，手机上只留名称与操作
const cells = {
  check: 'flex w-8 shrink-0 items-center justify-center self-stretch',
  name: 'flex min-w-0 flex-1 items-center gap-2 md:min-w-50 md:flex-[4_1_25rem]',
  size: 'w-22 shrink-0 grow text-end tabular-nums max-md:hidden',
  mode: 'ms-4 w-22 shrink-0 grow max-md:hidden',
  owner: 'w-34 shrink-0 grow truncate max-md:hidden',
  modify: 'w-38 shrink-0 grow tabular-nums max-md:hidden',
  actions: 'shrink-0 md:ms-2 md:w-44',
}

const rowClass =
  'flex min-h-10 items-center gap-2 border-b border-border-default px-2 max-md:min-h-13'
const gridClass = 'group relative flex min-w-0 flex-col items-center gap-2 rounded-md px-2 py-3'

/** 列表与网格共用的选中、悬停样式 */
const stateClass = (selected: boolean) =>
  selected ? 'bg-brand-subtle' : 'transition-colors hover:bg-bg-subtle'

const linkClass = 'cursor-pointer transition-colors hover:text-brand'

interface ListHeaderProps {
  checked: boolean
  indeterminate: boolean
  onToggleAll: () => void
  sortKey: string
  sortOrder: 'asc' | 'desc'
  onSort: (key: string) => void
}

export function ListHeader({
  checked,
  indeterminate,
  onToggleAll,
  sortKey,
  sortOrder,
  onSort,
}: ListHeaderProps) {
  const sortable = (key: string, title: string) => (
    <span className={clsx('inline-flex items-center gap-1', linkClass)} onClick={() => onSort(key)}>
      {title}
      <SortIcon order={sortKey === key ? sortOrder : undefined} />
    </span>
  )

  return (
    <div
      data-no-select
      className={clsx(
        rowClass,
        // 底色同其它表格的表头，叠在不透明底色上以盖住滚动的行
        'sticky top-0 z-10 cursor-default bg-bg-elevated bg-linear-[var(--ant-color-fill-alter),var(--ant-color-fill-alter)] font-semibold text-text-secondary',
      )}
    >
      <CheckCell checked={checked} indeterminate={indeterminate} onToggle={onToggleAll} />
      <div className={cells.name}>{sortable('name', $gettext('Name'))}</div>
      <div className={cells.size}>{sortable('size', $gettext('Size'))}</div>
      <div className={cells.mode}>{$gettext('Permission')}</div>
      <div className={cells.owner}>{$gettext('Owner / Group')}</div>
      <div className={cells.modify}>{sortable('modify', $gettext('Modification Time'))}</div>
      <div className={clsx(cells.actions, 'max-md:invisible')}>{$gettext('Actions')}</div>
    </div>
  )
}

interface CheckCellProps {
  className?: string
  checked: boolean
  indeterminate?: boolean
  onToggle: () => void
}

/** 整格可点，勾选框不获取焦点，以免挡住列表的快捷键 */
function CheckCell({ className = cells.check, checked, indeterminate, onToggle }: CheckCellProps) {
  return (
    <div
      className={clsx(className, 'cursor-pointer')}
      onClick={(e) => {
        e.stopPropagation()
        onToggle()
      }}
    >
      <Checkbox
        className="pointer-events-none"
        checked={checked}
        indeterminate={indeterminate}
        tabIndex={-1}
      />
    </div>
  )
}

interface CreateItemProps {
  grid: boolean
  dir: boolean
  pending: boolean
  onSubmit: (name: string) => void
  onCancel: () => void
}

/** 新建文件或文件夹时的输入行 */
export function CreateItem({ grid, dir, ...props }: CreateItemProps) {
  const input = (
    <NameInput
      {...props}
      dir={dir}
      placeholder={dir ? $gettext('Folder name') : $gettext('File name')}
    />
  )

  if (grid) {
    return (
      <div data-no-select className={gridClass}>
        <FileIcon name="" dir={dir} className="text-[2.5rem]" />
        {input}
      </div>
    )
  }
  return (
    <div data-no-select className={rowClass}>
      <div className={cells.check}>
        <Checkbox disabled />
      </div>
      <div className={cells.name}>
        <FileIcon name="" dir={dir} className="text-lg" />
        {input}
      </div>
    </div>
  )
}

interface NameInputProps {
  dir: boolean
  defaultValue?: string
  placeholder?: string
  pending: boolean
  onSubmit: (name: string) => void
  onCancel: () => void
}

/** 回车或失焦提交，提交期间只读而不禁用，以保留焦点 */
function NameInput({ dir, pending, onSubmit, onCancel, ...props }: NameInputProps) {
  const submitted = useRef<string>(undefined)

  const submit = (name: string) => {
    submitted.current = name
    onSubmit(name)
  }

  return (
    <Input
      {...props}
      autoFocus
      size="small"
      className="md:max-w-100"
      readOnly={pending}
      // 选中不含扩展名的部分，.tar.gz 算一个扩展名
      onFocus={({ target }) => {
        const { value } = target
        const base = dir ? value : value.replace(/^(.+?)(\.tar)?\.[^.]*$/, '$1')
        target.setSelectionRange(0, base.length)
      }}
      // 切到别的窗口、弹出错误框时不提交
      onBlur={({ target: { value } }) => {
        if (pending || !document.hasFocus() || isOverlayOpen()) return
        // 提交过仍在编辑说明没有成功，不再重复提交
        if (value === submitted.current) onCancel()
        else submit(value)
      }}
      onPressEnter={(e) => submit(e.currentTarget.value)}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.nativeEvent.isComposing && !pending) onCancel()
      }}
      onClick={(e) => e.stopPropagation()}
      // 保留输入框自带的菜单
      onContextMenu={(e) => e.stopPropagation()}
    />
  )
}

interface FileItemProps {
  item: FileInfo
  /** 搜索子目录时所在的相对目录，直属当前目录为空 */
  folder: string
  grid: boolean
  selected: boolean
  /** 已剪切，等待粘贴 */
  cut: boolean
  isProtected: boolean
  shared: boolean
  renaming: boolean
  /** 重命名正在提交 */
  pending: boolean
  onClick: (item: FileInfo, event: MouseEvent) => void
  onContextMenu: (item: FileInfo, event: MouseEvent) => void
  onToggle: (item: FileInfo) => void
  onAction: (key: ActionKey, item: FileInfo) => void
  /** 点“更多”，菜单出现在按钮下方 */
  onMore: (item: FileInfo, event: MouseEvent) => void
  onRename: (item: FileInfo, name: string) => void
  onRenameCancel: () => void
}

/** 列表的一行或网格的一格，回调须稳定，否则 memo 失效 */
export default memo(function FileItem(props: FileItemProps) {
  const { item, folder, grid, selected, cut, renaming, pending } = props
  const { onClick, onContextMenu, onToggle, onRename, onRenameCancel } = props

  const input = renaming && (
    <NameInput
      dir={item.dir}
      defaultValue={item.name}
      pending={pending}
      onSubmit={(name) => onRename(item, name)}
      onCancel={onRenameCancel}
    />
  )

  const container = (className: string, children: ReactNode) => (
    <div
      data-path={item.full}
      className={clsx('cursor-default', cut && 'opacity-50', stateClass(selected), className)}
      onClick={(e) => onClick(item, e)}
      onContextMenu={(e) => onContextMenu(item, e)}
    >
      {children}
    </div>
  )

  if (grid) {
    return container(
      gridClass,
      <>
        <CheckCell
          className={clsx(
            'absolute start-0 top-0 flex size-8 items-center justify-center',
            !selected && 'opacity-0 group-hover:opacity-100 pointer-coarse:opacity-100',
          )}
          checked={selected}
          onToggle={() => onToggle(item)}
        />
        <div className="relative px-2">
          <FileIcon name={item.name} dir={item.dir} className="text-[2.5rem]" />
          <div className="absolute end-0 bottom-0 flex">
            <Marks {...props} />
          </div>
        </div>
        {input || (
          <span
            // 单击即打开的部分
            data-open
            title={folder ? `${folder}/${item.name}` : item.name}
            className={clsx('line-clamp-2 text-center text-xs break-all', linkClass)}
          >
            {item.name}
          </span>
        )}
      </>,
    )
  }

  const name = item.symlink ? `${item.name} -> ${item.link}` : item.name
  const icon = <FileIcon name={item.name} dir={item.dir} className="text-lg" />
  return container(
    // 留出吸顶表头的高度
    clsx(rowClass, 'scroll-mt-10'),
    <>
      <CheckCell checked={selected} onToggle={() => onToggle(item)} />
      <div className={cells.name}>
        {input ? (
          <>
            {icon}
            {input}
          </>
        ) : (
          <>
            <div
              data-open
              title={name}
              className={clsx('flex min-w-0 items-center gap-2 self-stretch', linkClass)}
            >
              {icon}
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="truncate">{name}</span>
                  <Marks {...props} />
                </div>
                <div className="truncate text-xs text-text-tertiary md:hidden">
                  {[folder, !item.dir && item.size, item.modify].filter(Boolean).join(' · ')}
                </div>
              </div>
            </div>
            {folder && (
              // 只占文件名剩下的宽度
              <span
                title={folder}
                className="max-w-max flex-1 truncate text-xs text-text-tertiary max-md:hidden"
              >
                {folder}
              </span>
            )}
          </>
        )}
      </div>
      <Details {...props} />
    </>,
  )
})

/** 保护、不可变与分享标记 */
function Marks({ item, isProtected, shared }: FileItemProps) {
  return (
    <>
      {isProtected ? (
        <SafetyCertificateFilled className="text-success" />
      ) : (
        item.immutable && <LockFilled className="text-warning" />
      )}
      {shared && <ShareAltOutlined className="text-info" />}
    </>
  )
}

/** 名称以外的各列 */
function Details({ item, onAction, onMore }: FileItemProps) {
  const { isMobile } = useResponsive()

  const permission = (text: string) => (
    <span
      className={linkClass}
      onClick={(e) => {
        e.stopPropagation()
        onAction('permission', item)
      }}
    >
      {text}
    </span>
  )

  if (isMobile) {
    return (
      <Button
        type="text"
        icon={<EllipsisOutlined />}
        aria-label={$gettext('Actions')}
        onClick={(e) => {
          e.stopPropagation()
          onMore(item, e)
        }}
      />
    )
  }

  return (
    <>
      <div className={cells.size}>{item.dir ? <DirSize path={item.full} /> : item.size}</div>
      <div className={clsx(cells.mode, 'text-text-secondary tabular-nums')}>
        {permission(item.mode)}
      </div>
      <div
        className={clsx(cells.owner, 'text-text-secondary')}
        title={`${item.owner} / ${item.group}`}
      >
        {permission(`${item.owner} / ${item.group}`)}
      </div>
      <div className={clsx(cells.modify, 'text-text-secondary')}>{item.modify}</div>
      <Flex
        align="center"
        gap="medium"
        className={cells.actions}
        onClick={(e) => e.stopPropagation()}
      >
        <Button
          type="link"
          size="small"
          className="px-0"
          onClick={() => onAction(item.dir ? 'compress' : 'download', item)}
        >
          {item.dir ? $gettext('Compress') : $gettext('Download')}
        </Button>
        <Button
          type="link"
          size="small"
          className="px-0"
          icon={<DownOutlined />}
          iconPlacement="end"
          onClick={(e) => onMore(item, e)}
        >
          {$gettext('More')}
        </Button>
      </Flex>
    </>
  )
}

/** 目录大小点击后才计算 */
function DirSize({ path }: { path: string }) {
  const { data, mutate, isPending } = useMutation<string>({ mutationFn: () => file.size(path) })
  if (isPending) return <Spin size="small" />
  return (
    <a
      onClick={(e) => {
        e.stopPropagation()
        mutate()
      }}
    >
      {data ?? $gettext('Calculate')}
    </a>
  )
}
