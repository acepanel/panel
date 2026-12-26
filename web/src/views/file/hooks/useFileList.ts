import { keepPreviousData, useQuery } from '@tanstack/react-query'

import file from '@/api/panel/file'
import tamper from '@/api/panel/tamper'
import { usePagedTable } from '@/hooks/usePagedTable'
import { selectActiveTab, selectSort, useFileStore } from '@/stores'
import { dirname } from '@/utils/file'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import type { FileInfo } from '../types'

let listing = new AbortController()

/** 中止上一次列表请求，边输入边搜索时子目录搜索不会叠加 */
function nextSignal() {
  listing.abort()
  listing = new AbortController()
  return listing.signal
}

/** 剔除列表里已不存在的选中项 */
function pruneSelected(tabId: string, items: FileInfo[]) {
  const { selected, setSelected } = useFileStore.getState()
  const current = selected[tabId] ?? []
  const existing = new Set(items.map(({ full }) => full))
  const next = current.filter((path) => existing.has(path))
  if (next.length !== current.length) setSelected(tabId, next)
}

interface ListParams {
  tabId: string
  path: string
  keyword: string
  recursive: boolean
  sort: string
  showHidden: boolean
}

async function fetchList(params: ListParams, page: number, pageSize: number) {
  const { tabId, path, keyword, recursive, sort, showHidden } = params
  const send = () =>
    file.list(path, keyword, recursive, sort, page, pageSize, !showHidden, nextSignal())
  const loaded = queryClient.getQueryData<{ items: FileInfo[] | null }>([
    'file',
    'list',
    params,
    page,
    pageSize,
  ])
  // 没有内容时由列表区显示原因，不再弹提示
  const { total, items } = await (loaded?.items?.length ? send() : muteAlert(send))
  pruneSelected(tabId, items ?? [])
  return { total, items, path, page }
}

/** 当前标签的文件列表，以及各项的保护与分享状态 */
export function useFileList() {
  const { id: tabId, path, keyword, sub } = useFileStore(selectActiveTab)!
  const sort = useFileStore(selectSort)
  const showHidden = useFileStore((state) => state.showHidden)
  const recursive = !!keyword && sub

  const params = { tabId, path, keyword, recursive, sort, showHidden }

  const { data, items, ...table } = usePagedTable<FileInfo>({
    queryKey: ['file', 'list', params],
    queryFn: (page, pageSize) => fetchList(params, page, pageSize),
    defaultPageSize: 100,
    pageSizes: [100, 200, 500, 1000],
  })

  const paths = items.map(({ full }) => full)
  // 随列表一起刷新，防篡改未运行时全部为 false
  const { data: tamperState } = useQuery({
    queryKey: ['file', 'checkPaths', paths],
    queryFn: () => muteAlert(() => tamper.checkPaths(paths)),
    enabled: paths.length > 0,
    placeholderData: keepPreviousData,
  })
  const { data: shared } = useQuery({
    queryKey: ['file', 'shareList'],
    queryFn: () => muteAlert(() => file.shareList()),
    select: (shares: any[] | null) =>
      (shares ?? []).filter((share) => new Date(share.expired_at).getTime() > Date.now()),
  })
  const sharedSet = new Set(shared?.map((share) => share.path))

  // 切换目录期间显示的仍是旧列表，以列表自己的目录为准
  const listPath = data?.path ?? path

  return {
    ...table,
    items,
    paths,
    /** 内容换成另一目录或另一页时变化 */
    listKey: `${data?.path}:${data?.page}`,
    /** 正显示上一个目录的列表 */
    outdated: listPath !== path,
    protectable: !!tamperState?.running,
    isProtected: ({ full }: FileInfo) => !!tamperState?.items?.[full],
    isShared: ({ full }: FileInfo) => sharedSet.has(full),
    /** 相对于列表目录的所在目录，直属的为空 */
    folderOf: ({ full }: FileInfo) => dirname(full).slice(listPath.length).replace(/^\//, ''),
  }
}
