import { useQuery, type QueryKey } from '@tanstack/react-query'
import { Flex, Tag } from 'antd'
import { useMemo, useState, type ReactNode } from 'react'

import type { DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import RowActions from '@/components/system/RowActions'
import { useBulkDelete } from '@/hooks/useBulkDelete'
import { usePageSize } from '@/hooks/usePageSize'
import { useTablePagination } from '@/hooks/useTablePagination'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import { AccessRisk, directionText, ruleKey, useAccessRisks, type PortRange } from '../shared'

// 后端每次最多返回 10000 条
const maxLimit = 10000

interface RuleTableOptions {
  queryKey: QueryKey
  list: (page: number, pageSize: number) => Promise<any>
  remove: (rule: any) => Promise<unknown>
  /** 删除确认里显示的规则名 */
  nameOf: (rule: any) => string
  /** 覆盖的端口，用于提醒删除后可能断开 */
  rangeOf?: (rule: any) => PortRange
  match?: (rule: any, keyword: string) => boolean
  /** 工具栏主按钮，列表为空时也显示 */
  createButton: ReactNode
}

/** 规则类表格共用的搜索、分页、批量删除和公共列，全部取回后在本地筛选 */
export function useRuleTable({
  queryKey,
  list,
  remove,
  nameOf,
  rangeOf,
  match,
  createButton,
}: RuleTableOptions) {
  const [keyword, setKeyword] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = usePageSize(queryKey.join('/'))

  const { data, error, isFetching, refetch } = useQuery({
    queryKey,
    queryFn: async () => {
      const rules: any[] = []
      let total = Infinity
      for (let page = 1; (page - 1) * maxLimit < total; page++) {
        const data = await muteAlert(() => list(page, maxLimit))
        total = data.total
        rules.push(...(data.items ?? []))
      }
      return rules
    },
    // 切回页面时先显示上次的数据
    gcTime: 5 * 60_000,
  })
  const rules = data ?? []
  const filter = (rules: any[]) =>
    keyword && match ? rules.filter((rule) => match(rule, keyword)) : rules
  const matched = filter(rules)

  // 内容变化后的规则不再是勾选的那条
  const keys = useMemo(() => new Set(data?.map(ruleKey)), [data])
  const { selectedRowKeys, count, setSelectedRowKeys, unselect, rowSelection, bulkDelete } =
    useBulkDelete<string>({
      remove: (key) => remove(JSON.parse(key)),
      filter: (key) => keys.has(key),
      queryKey,
    })

  /** 删除后可能断开的只有放行规则 */
  const accessScopes = (rules: any[]) =>
    rangeOf
      ? rules
          .filter(({ strategy }) => strategy === 'accept')
          .map((rule) => ({ ...rule, range: rangeOf(rule) }))
      : []
  const selected = useMemo(
    () => selectedRowKeys.filter((key) => keys.has(key)).map((key) => JSON.parse(key)),
    [selectedRowKeys, keys],
  )
  const risks = useAccessRisks(accessScopes(selected))

  const pagination = useTablePagination({
    page,
    pageSize,
    total: matched.length,
    onChange: (page, size) => {
      setPage(page)
      setPageSize(size)
    },
  })

  const handleDelete = async (rule: any) => {
    await remove(rule)
    unselect(ruleKey(rule))
    void queryClient.invalidateQueries({ queryKey })
    message.success($gettext('Deleted successfully'))
  }

  const protocolColumn: DataTableColumn<any> = {
    title: $gettext('Protocol'),
    key: 'protocol',
    minWidth: 150,
    render: (_, row) => (
      <Flex wrap gap="small">
        <Tag>{row.protocol || $gettext('None')}</Tag>
        {/* 转发不区分网络协议 */}
        {row.family && <Tag>{row.family}</Tag>}
      </Flex>
    ),
  }

  const directionColumn: DataTableColumn<any> = {
    title: $gettext('Direction'),
    key: 'direction',
    minWidth: 110,
    render: (_, row) => <Tag>{directionText(row.direction)}</Tag>,
  }

  const actionColumn: DataTableColumn<any> = {
    title: $gettext('Actions'),
    key: 'actions',
    width: 90,
    render: (_, row) => (
      <RowActions
        actions={[
          deleteAction({
            content: (
              <Flex vertical gap="small">
                {$gettext('Are you sure you want to delete %{ name }?', { name: nameOf(row) })}
                <AccessRisk scopes={accessScopes([row])} />
              </Flex>
            ),
            onClick: () => handleDelete(row),
          }),
        ]}
      />
    ),
  }

  return {
    tableProps: {
      rowKey: ruleKey,
      striped: true,
      loading: isFetching,
      dataSource: matched,
      rowSelection,
      pagination,
      emptyAction: !keyword && createButton,
    },
    bulkDeleteProps: {
      count,
      onConfirm: bulkDelete,
      content:
        risks.length > 0
          ? [$gettext('Are you sure you want to delete %{count} items?', { count }), ...risks].join(
              ' ',
            )
          : undefined,
    },
    loading: isFetching,
    error,
    setSelectedRowKeys,
    /** 重新读取，得到符合当前搜索的规则，失败时为空 */
    refresh: async () => {
      const { data, isError } = await refetch()
      return isError ? undefined : filter(data ?? [])
    },
    handleSearch: (keyword: string) => {
      setKeyword(keyword)
      setPage(1)
    },
    protocolColumn,
    directionColumn,
    actionColumn,
  }
}
