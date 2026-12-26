import { ArrowUpOutlined, PlusOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { useDebounce, useSize } from 'ahooks'
import { Button, Empty, Flex, Input, Spin, Tree, type TreeDataNode } from 'antd'
import { useEffect, useRef, useState, type ComponentRef } from 'react'

import file from '@/api/panel/file'
import ContextMenu from '@/components/common/ContextMenu'
import FileIcon from '@/components/common/FileIcon'
import Popselect from '@/components/common/Popselect'
import AppButton from '@/components/system/AppButton'
import LoadError from '@/components/system/LoadError'
import { movedPath, useEditorStore } from '@/stores'
import { confirmDelete } from '@/utils/confirm'
import { message } from '@/utils/feedback'
import { dirname, joinPath } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'
import { refreshFiles } from '@/views/file/fileOps'
import type { FileInfo } from '@/views/file/types'

import { openInEditor } from './editorOps'
import InlineNameInput from './InlineNameInput'
import RootPathBar from './RootPathBar'
import { directoriesTo, isUnder } from './treePath'

interface FileNode extends TreeDataNode {
  key: string
  name: string
  dir: boolean
  children?: FileNode[]
}

/** 已载入的目录，以路径为键 */
type Directories = Record<string, FileInfo[]>

const treeKey = (rootPath: string) => ['file', 'tree', rootPath]

const CREATE_KEY = '__inline_create__'

const sortFiles = (items: FileInfo[] | null) =>
  (items ?? []).toSorted((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name))

const listDirectory = async (path: string) =>
  sortFiles((await file.list(path, '', false, 'name', 1, 1000)).items)

// 出错时按空目录处理，否则 Tree 会反复重试
const listSubdirectory = (path: string) => listDirectory(path).catch((): FileInfo[] => [])

const loadDirectory = async (rootPath: string, path: string) => {
  const items = await listSubdirectory(path)
  queryClient.setQueryData<Directories>(
    treeKey(rootPath),
    (prev) => prev && { ...prev, [path]: items },
  )
}

const toNode = ({ full, name, dir }: FileInfo, children?: FileNode[]): FileNode => ({
  key: full,
  // 悬停时显示完整名称
  title: name,
  name,
  dir,
  isLeaf: !dir,
  icon: <FileIcon name={name} dir={dir} />,
  children,
})

interface FileTreeProps {
  rootPath: string
  onRootPathChange: (path: string) => void
  /** 点选或新建文件后 */
  onOpen: () => void
}

export default function FileTree({ rootPath, onRootPathChange, onOpen }: FileTreeProps) {
  const activeTabPath = useEditorStore((state) => state.activeTabPath)
  const container = useRef<HTMLDivElement>(null)
  const size = useSize(container)
  const treeRef = useRef<ComponentRef<typeof Tree>>(null)
  const [expandedKeys, setExpandedKeys] = useState<string[]>([])
  // 选中的目录，切换标签后失效
  const [picked, setPicked] = useState<{ path: string; activeTabPath: string | null }>()
  const [creating, setCreating] = useState<{ parent: string; dir: boolean }>()
  const [renaming, setRenaming] = useState<string>()
  const [menu, setMenu] = useState<{ x: number; y: number; node: FileNode }>()
  const [keyword, setKeyword] = useState('')
  const debounced = useDebounce(keyword, { wait: 300 })

  const selected = picked?.activeTabPath === activeTabPath ? picked.path : activeTabPath
  const searching = keyword.trim() !== ''

  const tree = useQuery({
    queryKey: treeKey(rootPath),
    queryFn: async () => {
      const loaded = queryClient.getQueryData<Directories>(treeKey(rootPath))
      const next: Directories = {}
      // 只重取仍然存在的目录
      const load = async (path: string, items: FileInfo[]) => {
        next[path] = items
        await Promise.all(
          items
            .filter(({ full }) => loaded?.[full])
            .map(async ({ full }) => load(full, await listSubdirectory(full))),
        )
      }
      const send = () => listDirectory(rootPath)
      // 没有内容时由树的位置显示原因，不再弹提示
      await load(rootPath, await (loaded ? send() : muteAlert(send)))
      // 保留重取期间新展开的目录
      return { ...queryClient.getQueryData<Directories>(treeKey(rootPath)), ...next }
    },
  })
  const directories = tree.data

  const search = useQuery({
    queryKey: ['file', 'list', rootPath, debounced, true, 'name', 1, 100],
    queryFn: () => muteAlert(() => file.list(rootPath, debounced, true, 'name', 1, 100)),
    enabled: searching && debounced.trim() !== '',
  })

  // 展开到当前文件，途中的目录逐级载入
  const [revealed, setRevealed] = useState<{ key: string }>()
  const ready = !!directories
  useEffect(() => {
    if (!ready || !activeTabPath || !isUnder(activeTabPath, rootPath)) return
    let stale = false
    const reveal = async () => {
      const parents = directoriesTo(dirname(activeTabPath), rootPath)
      for (const parent of parents) {
        const loaded = queryClient.getQueryData<Directories>(treeKey(rootPath))
        if (!loaded?.[parent]) await loadDirectory(rootPath, parent)
      }
      if (stale) return
      setExpandedKeys((keys) => [...new Set([...keys, ...parents])])
      setRevealed({ key: activeTabPath })
    }
    void reveal()
    return () => {
      stale = true
    }
  }, [ready, activeTabPath, rootPath])

  useEffect(() => {
    if (creating) treeRef.current?.scrollTo({ key: CREATE_KEY })
  }, [creating])

  useEffect(() => {
    if (revealed && !searching) treeRef.current?.scrollTo(revealed)
  }, [revealed, searching])

  const buildNodes = (path: string): FileNode[] | undefined => {
    const nodes = directories?.[path]?.map((item) => toNode(item, buildNodes(item.full)))
    if (nodes && creating?.parent === path) {
      nodes.unshift({
        key: CREATE_KEY,
        title: '',
        name: '',
        dir: creating.dir,
        isLeaf: true,
        icon: <FileIcon name="" dir={creating.dir} />,
      })
    }
    return nodes
  }

  // 搜索结果中的目录点击即跳转，不展开
  const treeData = searching
    ? sortFiles(search.data?.items).map((item) => ({ ...toNode(item), isLeaf: true }))
    : buildNodes(rootPath)
  const pending = searching ? keyword !== debounced || search.isFetching : tree.isPending
  const { error, refetch } = searching ? search : tree

  const handleSelect = (node: FileNode) => {
    if (!node.dir) {
      onOpen()
      void openInEditor(node.key)
    } else if (searching) {
      setKeyword('')
      onRootPathChange(node.key)
    } else {
      setPicked({ path: node.key, activeTabPath })
    }
  }

  // 建在选中的目录或选中文件的所在目录，不在树中则建在根目录
  const handleCreate = (type: 'file' | 'dir') => {
    let parent = rootPath
    if (selected) {
      const siblings = directories?.[dirname(selected)]
      const isDir = siblings?.find(({ full }) => full === selected)?.dir
      if (isDir) parent = selected
      else if (siblings) parent = dirname(selected)
    }

    setKeyword('')
    setRenaming(undefined)
    setExpandedKeys((keys) => [...new Set([...keys, ...directoriesTo(parent, rootPath)])])
    setCreating({ parent, dir: type === 'dir' })
  }

  const submitCreate = async (name: string) => {
    const { parent, dir } = creating!
    const path = joinPath(parent, name)
    await file.create(path, dir)
    message.success($gettext('Created successfully'))
    await refreshFiles()
    setCreating(undefined)
    if (dir) return
    onOpen()
    await openInEditor(path)
  }

  const submitRename = async (path: string, name: string) => {
    const target = joinPath(dirname(path), name)
    // 后端会跳过已存在的目标，不报错
    const [exists] = await file.exist([target])
    if (exists) {
      message.error($gettext('Target name already exists'))
      return
    }
    await file.move([{ source: path, target, force: false }])
    message.success($gettext('Renamed successfully'))
    useEditorStore.getState().movePath(path, target)
    setExpandedKeys((keys) => keys.map((key) => movedPath(key, path, target)))
    setPicked(
      (prev) =>
        prev && {
          path: movedPath(prev.path, path, target),
          activeTabPath: prev.activeTabPath && movedPath(prev.activeTabPath, path, target),
        },
    )
    await refreshFiles()
    setRenaming(undefined)
  }

  const handleDelete = ({ key, name }: FileNode) =>
    void confirmDelete({
      title: $gettext('Delete'),
      content: $gettext('Are you sure you want to delete %{ name }?', { name }),
      onConfirm: async () => {
        await file.delete(key)
        message.success($gettext('Deleted successfully'))
        useEditorStore.getState().closePath(key)
        void refreshFiles()
      },
    })

  const handleMenuSelect = (action: string) => {
    const { node } = menu!
    setMenu(undefined)
    if (action === 'rename') {
      setCreating(undefined)
      setRenaming(node.key)
    } else if (action === 'delete') {
      handleDelete(node)
    } else {
      window.open(`/api/file/download?path=${encodeURIComponent(node.key)}`)
    }
  }

  const renderTitle = ({ key, name }: FileNode) => {
    if (key === CREATE_KEY) {
      return (
        <InlineNameInput
          key={String(creating?.dir)}
          placeholder={creating?.dir ? $gettext('Folder name') : $gettext('File name')}
          onSubmit={submitCreate}
          onCancel={() => setCreating(undefined)}
        />
      )
    }
    if (key === renaming) {
      return (
        <InlineNameInput
          defaultValue={name}
          onSubmit={(value) => submitRename(key, value)}
          onCancel={() => setRenaming(undefined)}
        />
      )
    }
    // 搜索结果显示相对路径
    return searching ? movedPath(key, rootPath, '').replace(/^\//, '') : name
  }

  return (
    <div className="flex h-full flex-col">
      <Flex align="center" className="shrink-0 p-2">
        <Button
          type="text"
          size="small"
          icon={<ArrowUpOutlined />}
          title={$gettext('Go Up')}
          onClick={() => onRootPathChange(dirname(rootPath))}
        />
        <AppButton
          type="text"
          size="small"
          icon={<ReloadOutlined />}
          title={$gettext('Refresh')}
          onClick={() => tree.refetch()}
        />
        <Popselect
          options={[
            { label: $gettext('New File'), value: 'file' },
            { label: $gettext('New Folder'), value: 'dir' },
          ]}
          onChange={handleCreate}
        >
          <Button type="text" size="small" icon={<PlusOutlined />} title={$gettext('New')} />
        </Popselect>
        <Input
          size="small"
          className="ms-2 min-w-0 flex-1"
          allowClear
          prefix={<SearchOutlined />}
          placeholder={$gettext('Search')}
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
        />
      </Flex>
      <RootPathBar value={rootPath} onChange={onRootPathChange} />
      <div ref={container} className="min-h-0 flex-1 overflow-hidden">
        {pending ? (
          <div className="flex h-full items-center justify-center">
            <Spin />
          </div>
        ) : error && (searching || !directories) ? (
          <div className="p-2">
            <LoadError error={error} onRetry={refetch} />
          </div>
        ) : treeData?.length ? (
          <Tree<FileNode>
            key={searching ? 'search' : rootPath}
            ref={treeRef}
            className="whitespace-nowrap select-none"
            classNames={{ item: '*:last:truncate' }}
            blockNode
            showIcon
            virtual
            height={size?.height}
            // 展开动画期间新节点不在列表中，无法滚动过去
            motion={false}
            expandAction="click"
            treeData={treeData}
            loadData={({ key }) => loadDirectory(rootPath, key)}
            expandedKeys={expandedKeys}
            selectedKeys={selected ? [selected] : []}
            titleRender={renderTitle}
            onExpand={(keys) => setExpandedKeys(keys as string[])}
            onSelect={(_, { node, nativeEvent }) => {
              // 文件列表里双击的第二击会落在刚弹出的编辑器上，键盘操作没有 nativeEvent
              if (!(nativeEvent?.detail > 1)) handleSelect(node)
            }}
            onRightClick={({ event, node }) => {
              if (node.key !== CREATE_KEY) {
                setMenu({ x: event.clientX, y: event.clientY, node })
              }
            }}
          />
        ) : (
          <Empty
            className="py-10"
            description={searching ? $gettext('No results found') : $gettext('No data')}
          />
        )}
      </div>
      <ContextMenu
        point={menu ?? null}
        items={[
          !menu?.node.dir ? { key: 'download', label: $gettext('Download') } : null,
          { key: 'rename', label: $gettext('Rename') },
          { key: 'delete', label: $gettext('Delete'), danger: true },
        ]}
        onSelect={handleMenuSelect}
        onClose={() => setMenu(undefined)}
      />
    </div>
  )
}
