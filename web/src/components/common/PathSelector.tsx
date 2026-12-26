import { ArrowUpOutlined, LoadingOutlined } from '@ant-design/icons'
import { useMutation } from '@tanstack/react-query'
import { Button, Flex, Input } from 'antd'
import { useState } from 'react'

import file from '@/api/panel/file'
import AppButton from '@/components/system/AppButton'
import AppModal from '@/components/system/AppModal'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'
import ModalFooter from '@/components/system/ModalFooter'
import RefreshButton from '@/components/system/RefreshButton'
import { usePx } from '@/design/scale'
import { usePagedTable } from '@/hooks/usePagedTable'
import { useRemoteSort } from '@/hooks/useRemoteSort'
import { message } from '@/utils/feedback'
import { checkName, dirname, joinPath } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'
import type { FileInfo } from '@/views/file/types'

import FileIcon from './FileIcon'
import PathBreadcrumb from './PathBreadcrumb'
import Popselect from './Popselect'

interface PathSelectorProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 打开时定位的目录，空则为 / */
  path: string
  /** true 只选目录，false 只选文件 */
  dir: boolean
  /** 选中原路径也触发，写回由调用方做 */
  onSelect: (path: string) => void
}

export default function PathSelector({
  open,
  onOpenChange,
  path,
  dir,
  onSelect,
}: PathSelectorProps) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      title={dir ? $gettext('Select Directory') : $gettext('Select File')}
    >
      <Browser
        initialPath={path || '/'}
        dir={dir}
        onSelect={(selected) => {
          onSelect(selected)
          onOpenChange(false)
        }}
        onCancel={() => onOpenChange(false)}
      />
    </AppModal>
  )
}

// 新建行的 key，真实路径都以 / 开头不会冲突
const CREATE_KEY = '__create__'

interface BrowserProps {
  initialPath: string
  dir: boolean
  onSelect: (path: string) => void
  onCancel: () => void
}

function Browser({ initialPath, dir, onSelect, onCancel }: BrowserProps) {
  const px = usePx()
  const [path, setPath] = useState(initialPath)
  const [creating, setCreating] = useState<'file' | 'folder'>()
  const [sizes, setSizes] = useState<Record<string, string>>({})
  const { sortParams, sortOrderOf, handleTableChange } = useRemoteSort()
  const sort = `${sortParams.order === 'desc' ? '-' : ''}${sortParams.sort ?? ''}`

  // 初始目录打不开时逐级退到上级
  const [located, setLocated] = useState(false)
  const { data, error, items, loading, pagination, reload } = usePagedTable<FileInfo>({
    queryKey: ['file', 'list', path, sort],
    queryFn: (page, pageSize) => muteAlert(() => file.list(path, '', false, sort, page, pageSize)),
    defaultPageSize: 100,
    pageSizes: [100, 200, 500, 1000, 1500, 2000, 5000],
  })

  if (!located && (data || path === '/')) setLocated(true)
  else if (!located && error) setPath(dirname(path))

  const handleOpen = (next: string) => {
    setLocated(true)
    setPath(next)
    setCreating(undefined)
    setSizes({})
  }

  const handleSize = async (target: string) => {
    const size = await file.size(target)
    setSizes((prev) => ({ ...prev, [target]: size }))
  }

  // 新建行的输入框占满整行
  const onCell = (row: FileInfo) => ({ colSpan: row.full === CREATE_KEY ? 0 : 1 })

  const columns: DataTableColumn<FileInfo>[] = [
    {
      title: $gettext('Name'),
      key: 'name',
      minWidth: 178,
      ellipsis: true,
      sorter: true,
      sortOrder: sortOrderOf('name'),
      onCell: (row) => ({ colSpan: row.full === CREATE_KEY ? columns.length : 1 }),
      render: (_, row) => {
        if (row.full === CREATE_KEY) {
          return <CreateInput path={path} dir={row.dir} onClose={() => setCreating(undefined)} />
        }
        const name = (
          <>
            <FileIcon name={row.name} dir={row.dir} className="me-2 align-middle text-xl/0" />
            {row.symlink ? `${row.name} -> ${row.link}` : row.name}
          </>
        )
        return row.dir ? <a onClick={() => handleOpen(row.full)}>{name}</a> : name
      },
    },
    { title: $gettext('Permissions'), key: 'mode', dataIndex: 'mode', width: 100, onCell },
    {
      title: $gettext('Owner / Group'),
      key: 'owner',
      width: 130,
      ellipsis: true,
      onCell,
      render: (_, row) => `${row.owner} / ${row.group}`,
    },
    {
      title: $gettext('Size'),
      key: 'size',
      width: 100,
      onCell,
      render: (_, row) =>
        row.dir
          ? (sizes[row.full] ?? (
              <AppButton
                type="link"
                size="small"
                className="px-0"
                onClick={() => handleSize(row.full)}
              >
                {$gettext('Calculate')}
              </AppButton>
            ))
          : row.size,
    },
    {
      title: $gettext('Modification Time'),
      key: 'modify',
      dataIndex: 'modify',
      width: 180,
      onCell,
    },
  ]

  return (
    <>
      <Flex gap="small" className="mb-4">
        <Popselect
          trigger={['click']}
          options={[
            { label: $gettext('File'), value: 'file' },
            { label: $gettext('Folder'), value: 'folder' },
          ]}
          onChange={setCreating}
        >
          <Button>{$gettext('Create')}</Button>
        </Popselect>
        <Button
          title={$gettext('Up')}
          icon={<ArrowUpOutlined />}
          onClick={() => handleOpen(dirname(path))}
        />
        <PathBreadcrumb value={path} onChange={handleOpen} />
        <RefreshButton loading={loading} onClick={reload} />
      </Flex>
      {located && error && <LoadError error={error} onRetry={reload} />}
      {/* 加载期间仍显示旧列表，须禁止点击 */}
      <div inert={loading} hidden={located && !!error}>
        <DataTable
          // 换目录、新建时回到顶部
          key={`${path}:${creating}`}
          virtual
          striped
          size="small"
          rowKey="full"
          scroll={{ y: '60vh' }}
          loading={loading}
          columns={columns}
          dataSource={
            creating
              ? [{ full: CREATE_KEY, name: '', dir: creating === 'folder' } as FileInfo, ...items]
              : items
          }
          rowSelection={{
            type: 'radio',
            fixed: true,
            columnWidth: px(48),
            selectedRowKeys: [],
            getCheckboxProps: (row) => ({ disabled: row.full === CREATE_KEY || row.dir !== dir }),
            onSelect: (row) => onSelect(row.full),
          }}
          onChange={handleTableChange}
          pagination={pagination}
        />
      </div>
      {dir && (
        <ModalFooter
          okText={$gettext('Select Current Directory')}
          onOk={() => onSelect(path)}
          onCancel={onCancel}
        />
      )}
    </>
  )
}

interface CreateInputProps {
  path: string
  dir: boolean
  onClose: () => void
}

function CreateInput({ path, dir, onClose }: CreateInputProps) {
  const { mutate, isPending } = useMutation({
    mutationFn: (name: string) => file.create(joinPath(path, name), dir),
    onSuccess: () => {
      onClose()
      void queryClient.invalidateQueries({ queryKey: ['file'] })
      message.success($gettext('Created successfully'))
    },
  })

  const handleSubmit = (input: string) => {
    if (isPending) return
    const name = input.trim()
    if (!name) onClose()
    else if (checkName(name)) mutate(name)
    else message.error($gettext('Invalid name'))
  }

  return (
    // 手机上限制宽度，否则聚焦时表格会横向滚动
    <Flex align="center" gap="small" className="max-md:max-w-60">
      <FileIcon name="" dir={dir} className="text-xl" />
      <Input
        autoFocus
        size="small"
        disabled={isPending}
        placeholder={dir ? $gettext('Folder name') : $gettext('File name')}
        suffix={isPending ? <LoadingOutlined /> : <span />}
        onPressEnter={(e) => handleSubmit(e.currentTarget.value)}
        onBlur={(e) => handleSubmit(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Escape' || e.nativeEvent.isComposing) return
          // 避免关闭弹窗
          e.stopPropagation()
          onClose()
        }}
      />
    </Flex>
  )
}
