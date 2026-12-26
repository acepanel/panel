import { useQuery } from '@tanstack/react-query'

import database from '@/api/panel/database'
import { muteAlert } from '@/utils/http'

/** 全部用户，接口不支持筛选，由页面自己过滤 */
export const useDatabaseUsers = () => {
  const { data, error, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['database', 'userList', 1, 10000],
    queryFn: () => muteAlert(() => database.userList(1, 10000)),
    // 切换标签时先显示上次的数据
    gcTime: 5 * 60_000,
  })

  return { users: (data?.items ?? []) as any[], error, isLoading, isFetching, refetch }
}
