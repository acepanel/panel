import { NTag } from 'naive-ui'
import { useGettext } from 'vue3-gettext'

import AppButton from '@/components/system/AppButton.vue'
import { useBulkDelete } from '@/components/system/composables/useBulkDelete'
import { useConfirm } from '@/components/system/composables/useConfirm'
import { usePagedTable } from '@/components/system/composables/usePagedTable'

export const protocolOptions = [
  { label: 'TCP', value: 'tcp' },
  { label: 'UDP', value: 'udp' },
  { label: 'TCP/UDP', value: 'tcp/udp' },
]

export const familyOptions = [
  { label: 'IPv4', value: 'ipv4' },
  { label: 'IPv6', value: 'ipv6' },
]

// 带译文的选项要在组件 setup 里生成
export function useFirewallOptions() {
  const { $gettext } = useGettext()
  return {
    strategyOptions: [
      { label: $gettext('Accept'), value: 'accept' },
      { label: $gettext('Drop'), value: 'drop' },
      { label: $gettext('Reject'), value: 'reject' },
    ],
    directionOptions: [
      { label: $gettext('Inbound'), value: 'in' },
      { label: $gettext('Outbound'), value: 'out' },
    ],
  }
}

/**
 * 端口规则、IP 规则、端口转发三张表共用的分页、勾选删除和公共列
 * 规则没有 ID，整行序列化后作为行键，删除时再解析回规则
 */
export function useRuleTable(
  list: Parameters<typeof usePagedTable>[0],
  remove: (rule: any) => PromiseLike<unknown>,
) {
  const { $gettext } = useGettext()
  const { confirmDelete } = useConfirm()

  const { loading, data, page, pageSize, refresh, pagination } = usePagedTable(list)

  const selectedRowKeys = ref<string[]>([])
  const rowKey = (row: any) => JSON.stringify(row)

  const handleDelete = async (row: any) => {
    await remove(row)
    refresh()
    window.$message.success($gettext('Deleted successfully'))
  }

  const deleteSelected = useBulkDelete(selectedRowKeys, (key) => remove(JSON.parse(key)), refresh)

  // 未勾选时同步返回，避免删除按钮闪一下加载图标
  const batchDelete = () => {
    if (selectedRowKeys.value.length === 0) {
      window.$message.info($gettext('Please select rules to delete'))
      return
    }
    return deleteSelected()
  }

  const tagColumn = (title: string, key: 'protocol' | 'family') => ({
    title,
    key,
    width: 150,
    resizable: true,
    ellipsis: { tooltip: true },
    render: (row: any) =>
      h(NTag, null, { default: () => (row[key] !== '' ? row[key] : $gettext('None')) }),
  })

  const protocolColumn = tagColumn($gettext('Transport Protocol'), 'protocol')
  const familyColumn = tagColumn($gettext('Network Protocol'), 'family')

  const directionColumn = {
    title: $gettext('Direction'),
    key: 'direction',
    width: 150,
    render: (row: any) =>
      h(
        NTag,
        { type: row.direction === 'in' ? 'info' : 'default' },
        {
          default: () => {
            switch (row.direction) {
              case 'in':
                return $gettext('Inbound')
              case 'out':
                return $gettext('Outbound')
              default:
                return $gettext('Unknown')
            }
          },
        },
      ),
  }

  const actionColumn = {
    title: $gettext('Actions'),
    key: 'actions',
    width: 200,
    hideInExcel: true,
    render: (row: any) =>
      h(
        AppButton,
        {
          size: 'small',
          type: 'error',
          onClick: async () => {
            const ok = await confirmDelete({
              content: $gettext('Are you sure you want to delete?'),
            })
            if (ok) await handleDelete(row)
          },
        },
        { default: () => $gettext('Delete') },
      ),
  }

  return {
    loading,
    data,
    page,
    pageSize,
    refresh,
    pagination,
    selectedRowKeys,
    rowKey,
    batchDelete,
    protocolColumn,
    familyColumn,
    directionColumn,
    actionColumn,
  }
}
