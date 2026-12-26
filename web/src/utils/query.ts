import { QueryClient, QueryObserver } from '@tanstack/react-query'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: false,
      refetchOnWindowFocus: false,
      staleTime: 0,
      gcTime: 0,
      networkMode: 'always',
    },
    mutations: { networkMode: 'always' },
  },
})

/** 占住当前正在使用的查询，避免页面隐藏后数据被回收，返回释放函数 */
export function holdActiveQueries() {
  const releases = queryClient
    .getQueryCache()
    .findAll({ type: 'active' })
    .map((query) =>
      new QueryObserver(queryClient, {
        ...query.options,
        queryKey: query.queryKey,
        enabled: false,
      }).subscribe(() => {}),
    )
  return () => releases.forEach((release) => release())
}
