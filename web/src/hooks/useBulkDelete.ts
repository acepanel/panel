import type { QueryKey } from '@tanstack/react-query'
import type { TableProps } from 'antd'
import { type Key, useState } from 'react'

import { runBulk } from '@/utils/bulk'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

interface BulkDeleteOptions<K> {
  /** 须同步发起请求，失败提示由本 hook 汇总 */
  remove: (key: K) => Promise<unknown>
  /** 删除后要刷新的查询 */
  queryKey: QueryKey
  /** 返回 false 的勾选项不删除，也不计入数量 */
  filter?: (key: K) => boolean
}

/** 表格勾选与批量删除，删除失败的行保留勾选 */
export function useBulkDelete<K extends Key = any>(options: BulkDeleteOptions<K>) {
  const [selectedRowKeys, setSelectedRowKeys] = useState<K[]>([])
  const keys = options.filter ? selectedRowKeys.filter(options.filter) : selectedRowKeys

  const rowSelection: TableProps<any>['rowSelection'] = {
    selectedRowKeys,
    preserveSelectedRowKeys: true,
    fixed: true,
    onChange: (keys) => setSelectedRowKeys(keys as K[]),
  }

  const bulkDelete = async () => {
    const failed = await runBulk(keys, {
      run: options.remove,
      success: $gettext('Deleted successfully'),
    })
    setSelectedRowKeys(failed)
    void queryClient.invalidateQueries({ queryKey: options.queryKey })
  }

  return {
    selectedRowKeys,
    setSelectedRowKeys,
    /** 将被删除的数量 */
    count: keys.length,
    /** 取消勾选一行，单独删除后调用 */
    unselect: (key: K) => setSelectedRowKeys((keys) => keys.filter((item) => item !== key)),
    rowSelection,
    bulkDelete,
  }
}
