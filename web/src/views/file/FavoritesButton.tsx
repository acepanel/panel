import {
  CloseOutlined,
  EditOutlined,
  LoadingOutlined,
  StarFilled,
  StarOutlined,
} from '@ant-design/icons'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Button, Empty, Flex, Input, Popover, Spin } from 'antd'
import clsx from 'clsx'
import { useState, type ReactNode } from 'react'

import FileIcon from '@/components/common/FileIcon'
import SortableList, { DragHandle } from '@/components/common/SortableList'
import AppButton from '@/components/system/AppButton'
import LoadState from '@/components/system/LoadState'
import { useFileStore } from '@/stores'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

import { toggleFavorite } from './fileOps'
import type { FileFavorite } from './types'

interface FavoritesProps {
  /** 当前目录 */
  path: string
  onSelect: (path: string) => void
}

export default function FavoritesButton({ path, onSelect }: FavoritesProps) {
  const isFavorite = useFileStore(({ favorites }) => favorites.some((item) => item.path === path))
  const [open, setOpen] = useState(false)

  const { isSuccess, error, refetch } = useQuery({
    queryKey: ['fileFavorites'],
    queryFn: async () => {
      await muteAlert(useFileStore.getState().loadFavorites)
      return true
    },
  })

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger="click"
      placement="bottom"
      arrow={false}
      destroyOnHidden
      content={
        <Favorites
          path={path}
          onSelect={(target) => {
            setOpen(false)
            onSelect(target)
          }}
          placeholder={
            isSuccess ? (
              <Empty description={$gettext('No favorites yet')} className="my-4" />
            ) : (
              <LoadState error={error} onRetry={refetch} />
            )
          }
        />
      }
    >
      <Button
        color={isFavorite ? 'primary' : 'default'}
        variant="outlined"
        icon={isFavorite ? <StarFilled /> : <StarOutlined />}
        title={$gettext('Favorites')}
      />
    </Popover>
  )
}

function Favorites({ path, onSelect, placeholder }: FavoritesProps & { placeholder: ReactNode }) {
  const favorites = useFileStore((state) => state.favorites)
  const isFavorite = favorites.some((item) => item.path === path)

  const { mutate: move, isPending: sorting } = useMutation({
    mutationFn: ({ from, to }: { from: number; to: number }) =>
      useFileStore
        .getState()
        .sortFavorites(favorites.toSpliced(from, 1).toSpliced(to, 0, favorites[from]!)),
  })

  return (
    <div className="w-80 max-w-[calc(100vw-4rem)]">
      <Flex align="center" justify="space-between" className="mb-2">
        <span className="font-semibold">{$gettext('Favorites')}</span>
        <AppButton type="link" size="small" className="px-0" onClick={() => toggleFavorite(path)}>
          {isFavorite ? $gettext('Remove current directory') : $gettext('Add current directory')}
        </AppButton>
      </Flex>
      {favorites.length ? (
        <Spin spinning={sorting}>
          <div className="-mx-2 max-h-80 overflow-y-auto">
            <SortableList
              items={favorites.map((item) => ({ ...item, _id: String(item.id) }))}
              onMove={(from, to) => move({ from, to })}
              disabled={sorting}
            >
              {(item) => (
                <FavoriteItem item={item} active={item.path === path} onSelect={onSelect} />
              )}
            </SortableList>
          </div>
        </Spin>
      ) : (
        placeholder
      )}
    </div>
  )
}

interface FavoriteItemProps {
  item: FileFavorite
  active: boolean
  onSelect: (path: string) => void
}

function FavoriteItem({ item, active, onSelect }: FavoriteItemProps) {
  const { id, path, remark } = item
  const [editing, setEditing] = useState(false)

  return (
    <Flex
      align="center"
      gap="small"
      className={clsx(
        'cursor-pointer rounded-sm px-2 py-1.5 transition-colors',
        active ? 'bg-brand-subtle' : 'hover:bg-[var(--ant-control-item-bg-hover)]',
      )}
      onClick={() => onSelect(path)}
    >
      <DragHandle />
      <FileIcon name="" dir className="shrink-0" />
      <div className="min-w-0 flex-1">
        {editing ? (
          <RemarkInput id={id} remark={remark} onClose={() => setEditing(false)} />
        ) : (
          <div className="truncate">{remark || path.split('/').pop() || '/'}</div>
        )}
        <div className="truncate text-xs text-text-tertiary">{path}</div>
      </div>
      <Flex className="shrink-0" onClick={(e) => e.stopPropagation()}>
        <Button
          type="text"
          size="small"
          icon={<EditOutlined />}
          title={$gettext('Remark')}
          onClick={() => setEditing(true)}
        />
        <AppButton
          type="text"
          size="small"
          icon={<CloseOutlined />}
          title={$gettext('Remove from Favorites')}
          onClick={() => toggleFavorite(path)}
        />
      </Flex>
    </Flex>
  )
}

interface RemarkInputProps {
  id: number
  remark: string
  onClose: () => void
}

/** 回车或失焦保存，未改则直接退出编辑 */
function RemarkInput({ id, remark, onClose }: RemarkInputProps) {
  const { mutate, isPending } = useMutation({
    mutationFn: (value: string) => useFileStore.getState().updateFavoriteRemark(id, value),
    onSettled: onClose,
  })

  const commit = (value: string) => {
    if (isPending) return
    const next = value.trim()
    if (next === remark) onClose()
    else mutate(next)
  }

  return (
    <Input
      autoFocus
      size="small"
      defaultValue={remark}
      placeholder={$gettext('Remark')}
      // 禁用会丢失焦点
      readOnly={isPending}
      suffix={isPending ? <LoadingOutlined /> : <span />}
      onPressEnter={(e) => commit(e.currentTarget.value)}
      onBlur={(e) => commit(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        // 只退出编辑，不收起气泡
        e.stopPropagation()
        onClose()
      }}
    />
  )
}
