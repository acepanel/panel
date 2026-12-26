import { ArrowUpOutlined, FolderAddOutlined, LinkOutlined } from '@ant-design/icons'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useSize } from 'ahooks'
import { Button, Card, Flex, Input, Popover, Select, Space, type TableProps } from 'antd'
import { useRef, useState } from 'react'

import ssh from '@/api/panel/ssh'
import FileIcon from '@/components/common/FileIcon'
import PathBreadcrumb from '@/components/common/PathBreadcrumb'
import AppButton from '@/components/system/AppButton'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import RefreshButton from '@/components/system/RefreshButton'
import { usePx } from '@/design/scale'
import { useAsyncPending } from '@/hooks/useAsyncPending'
import { formatDateTime } from '@/utils/common'
import { dirname, formatBytes, joinPath } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

export interface SftpFile {
  name: string
  size: number
  mode: string
  /** 秒级时间戳 */
  mod_time: number
  is_dir: boolean
  is_link: boolean
}

export interface SftpLocation {
  /** 0 为面板本机 */
  hostId: number
  path: string
  selected: SftpFile[]
}

type SorterResult = Exclude<
  Parameters<NonNullable<TableProps<SftpFile>['onChange']>>[2],
  readonly unknown[]
>

interface SftpBrowserProps {
  hosts: { label: string; value: number }[]
  value: SftpLocation
  onChange: (value: SftpLocation) => void
}

/** 窄于此宽度时不显示修改时间 */
const TIME_MIN_WIDTH = 520

/** 目录总在文件前面 */
const sorterOf =
  (compare: (a: SftpFile, b: SftpFile) => number): DataTableColumn<SftpFile>['sorter'] =>
  (a, b, order) =>
    a.is_dir === b.is_dir ? compare(a, b) : a.is_dir === (order === 'ascend') ? -1 : 1

export default function SftpBrowser({ hosts, value, onChange }: SftpBrowserProps) {
  const { hostId, path, selected } = value
  const px = usePx()
  const [mkdirOpen, setMkdirOpen] = useState(false)
  const [mkdirName, setMkdirName] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const listSize = useSize(listRef)
  // 换目录后保留排序
  const [sort, setSort] = useState<SorterResult>({})

  const { data, error, isFetching, isPlaceholderData, refetch } = useQuery<SftpFile[] | null>({
    queryKey: ['ssh', 'listFiles', hostId, path],
    queryFn: () => muteAlert(() => ssh.listFiles(hostId, path)),
    placeholderData: keepPreviousData,
  })
  // 读取失败时以错误代替列表
  const files = error ? [] : (data ?? [])
  const selectedNames = selected.map((file) => file.name)

  const handleOpen = (next: string) => {
    if (next !== path) onChange({ hostId, path: next, selected: [] })
  }

  const handleSelect = (names: string[]) => {
    const picked = new Set(names)
    onChange({ ...value, selected: files.filter((file) => picked.has(file.name)) })
  }

  const handleToggle = ({ name }: SftpFile) =>
    handleSelect(
      selectedNames.includes(name)
        ? selectedNames.filter((item) => item !== name)
        : [...selectedNames, name],
    )

  const sortOf = (key: string, compare: (a: SftpFile, b: SftpFile) => number) => ({
    key,
    sorter: sorterOf(compare),
    sortOrder: sort.columnKey === key ? sort.order : null,
  })

  const handleRefresh = () => {
    onChange({ ...value, selected: [] })
    void refetch()
  }

  const columns: DataTableColumn<SftpFile>[] = [
    {
      ...sortOf('name', (a, b) => a.name.localeCompare(b.name)),
      title: $gettext('Name'),
      minWidth: 150,
      ellipsis: true,
      render: (_, { name, is_dir, is_link }) => {
        // 行高为 0，不撑高所在的行
        const iconClass = 'me-2 align-[-0.1875rem] text-lg/0'
        const content = (
          <>
            {is_link ? (
              <LinkOutlined className={iconClass} />
            ) : (
              <FileIcon name={name} dir={is_dir} className={iconClass} />
            )}
            {name}
          </>
        )
        if (!is_dir && !is_link) return content
        return (
          <a
            onClick={(e) => {
              e.stopPropagation()
              handleOpen(joinPath(path, name))
            }}
          >
            {content}
          </a>
        )
      },
    },
    {
      ...sortOf('size', (a, b) => a.size - b.size),
      title: $gettext('Size'),
      width: 110,
      align: 'end',
      render: (_, file) => (file.is_dir ? '-' : formatBytes(file.size)),
    },
  ]
  if ((listSize?.width ?? 0) >= px(TIME_MIN_WIDTH)) {
    columns.push({
      ...sortOf('mod_time', (a, b) => a.mod_time - b.mod_time),
      title: $gettext('Modification Time'),
      width: 170,
      className: 'tabular-nums',
      render: (_, { mod_time }) => (mod_time > 0 ? formatDateTime(mod_time * 1000) : '-'),
    })
  }

  return (
    <Card className="h-full" classNames={{ body: 'flex h-full flex-col gap-3' }}>
      <Flex wrap gap="small">
        <Select
          className="w-full xl:w-35"
          value={hostId}
          options={hosts}
          onChange={(id) => onChange({ hostId: id, path: '/', selected: [] })}
        />
        <PathBreadcrumb value={path} onChange={handleOpen} />
        <Space.Compact>
          <Button
            title={$gettext('Parent Directory')}
            icon={<ArrowUpOutlined />}
            onClick={() => handleOpen(dirname(path))}
          />
          <RefreshButton loading={isFetching} onClick={handleRefresh} />
          <Popover
            trigger="click"
            placement="bottom"
            destroyOnHidden
            open={mkdirOpen}
            onOpenChange={setMkdirOpen}
            content={
              <MkdirForm
                hostId={hostId}
                path={path}
                name={mkdirName}
                onNameChange={setMkdirName}
                onClose={() => setMkdirOpen(false)}
              />
            }
          >
            <Button title={$gettext('Create Directory')} icon={<FolderAddOutlined />} />
          </Popover>
        </Space.Compact>
      </Flex>
      {/* 进入目录期间仍显示旧列表，须禁止点击 */}
      <div ref={listRef} className="flex min-h-0 flex-1 flex-col" inert={isPlaceholderData}>
        <DataTable
          // 换目录时回到顶部
          key={`${hostId}:${path}`}
          virtual
          striped
          size="small"
          rowKey="name"
          rowClassName="cursor-pointer"
          fill
          loading={isFetching}
          columns={columns}
          dataSource={files}
          emptyText={error?.message ?? $gettext('Empty directory')}
          emptyAction={
            error && <AppButton onClick={() => refetch()}>{$gettext('Retry')}</AppButton>
          }
          rowSelection={{
            selectedRowKeys: selectedNames,
            onChange: (names) => handleSelect(names as string[]),
          }}
          onRow={(file) => ({ onClick: () => handleToggle(file) })}
          onChange={(_, __, sorter) => setSort(sorter as SorterResult)}
        />
      </div>
    </Card>
  )
}

interface MkdirFormProps {
  hostId: number
  path: string
  /** 保存在外层，创建失败后气泡收起也不丢 */
  name: string
  onNameChange: (name: string) => void
  onClose: () => void
}

function MkdirForm({ hostId, path, name, onNameChange, onClose }: MkdirFormProps) {
  const [pending, run] = useAsyncPending()

  const handleCreate = async () => {
    const dir = name.trim()
    if (!dir) return
    await ssh.mkdir(hostId, joinPath(path, dir))
    void queryClient.invalidateQueries({ queryKey: ['ssh', 'listFiles', hostId, path] })
    onNameChange('')
    onClose()
  }

  return (
    <Flex gap="small">
      <Input
        autoFocus
        className="w-40"
        placeholder={$gettext('Directory name')}
        disabled={pending}
        value={name}
        onChange={(e) => onNameChange(e.target.value)}
        onPressEnter={() => run(handleCreate)}
      />
      <AppButton type="primary" loading={pending} onClick={() => run(handleCreate)}>
        {$gettext('Create')}
      </AppButton>
    </Flex>
  )
}
