import { useQuery } from '@tanstack/react-query'
import { Button } from 'antd'
import { useState } from 'react'

import app from '@/api/panel/app'
import environment from '@/api/panel/environment'
import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import { modal } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { notifyTaskSubmitted } from '@/utils/task'

import { ENVIRONMENT_CATEGORY, fromApp, fromEnvironment, type Item } from './items'
import ItemTable from './ItemTable'
import StoreToolbar from './StoreToolbar'
import type { App, Category, Environment } from './types'

const matches = ({ name, description, categories }: Item, category: string, keyword: string) =>
  (!category || categories.includes(category)) &&
  `${name}\n${description}`.toLowerCase().includes(keyword.toLowerCase())

export default function InstalledView({ onBrowse }: { onBrowse: () => void }) {
  const [category, setCategory] = useState('')
  const [keyword, setKeyword] = useState('')
  const [selected, setSelected] = useState<string[]>([])

  const categories = useQuery<Category[] | null>({
    queryKey: ['app', 'categories'],
    queryFn: () => muteAlert(() => app.categories()),
  })
  const apps = useQuery<{ items: App[] | null }>({
    queryKey: ['app', 'list', { installed: true }],
    queryFn: () => muteAlert(() => app.list(1, 10000, undefined, undefined, true)),
  })
  const environments = useQuery<Environment[] | null>({
    queryKey: ['environment', 'list', { installed: true }],
    queryFn: () => muteAlert(() => environment.list(undefined, undefined, true)),
  })

  // 数据到齐再显示，免得行位置跳动
  const pending = categories.isPending || apps.isPending || environments.isPending
  const loading = categories.isFetching || apps.isFetching || environments.isFetching
  const tabs = [
    ...(categories.data ?? []),
    { label: $gettext('Operating Environment'), value: ENVIRONMENT_CATEGORY },
  ]
  const tabIndex = (item: Item) => tabs.findIndex(({ value }) => item.categories.includes(value))
  const items = pending
    ? []
    : [
        ...(apps.data?.items ?? []).map(fromApp),
        ...(environments.data ?? []).map(fromEnvironment),
      ].toSorted((a, b) => tabIndex(a) - tabIndex(b))
  const updatable = items.some((item) => item.updatable)
  const updating = items.filter((item) => item.updatable && selected.includes(item.key))

  const handleRefresh = () =>
    Promise.all([categories.refetch(), apps.refetch(), environments.refetch()])

  const handleBulkUpdate = async () => {
    const results = await Promise.allSettled(updating.map(({ update }) => muteAlert(update)))
    const failed = updating.flatMap(({ key, name }, index) => {
      const result = results[index]!
      return result.status === 'rejected'
        ? [{ key, reason: `${name}: ${(result.reason as Error).message}` }]
        : []
    })
    // 提交失败的仍勾选，可直接重试
    setSelected(failed.map(({ key }) => key))
    if (failed.length < updating.length) notifyTaskSubmitted()
    if (failed.length === 0) return
    modal.error({
      title: $gettext('Failed: %{ count }', { count: failed.length }),
      content: failed.map(({ reason }) => reason).join('\n'),
      className: 'whitespace-pre-wrap',
    })
  }

  return (
    <>
      <StoreToolbar
        categories={tabs.filter(
          ({ value }) =>
            value === category || items.some((item) => item.categories.includes(value)),
        )}
        category={category}
        onCategoryChange={setCategory}
        onSearch={setKeyword}
        loading={loading}
        onRefresh={handleRefresh}
      >
        {updatable && (
          <ConfirmDialog
            title={$gettext('Confirm Update')}
            content={$gettext(
              'Updating may reset related configurations to default state, are you sure to update the selected apps and environments?',
            )}
            okText={$gettext('Update')}
            onConfirm={handleBulkUpdate}
          >
            <AppButton disabled={!updating.length}>
              {updating.length ? `${$gettext('Update')} (${updating.length})` : $gettext('Update')}
            </AppButton>
          </ConfirmDialog>
        )}
      </StoreToolbar>
      <ItemTable
        status
        show
        loading={loading}
        error={categories.error ?? apps.error ?? environments.error}
        onRetry={handleRefresh}
        dataSource={items.filter((item) => matches(item, category, keyword))}
        rowSelection={
          updatable
            ? {
                selectedRowKeys: updating.map(({ key }) => key),
                preserveSelectedRowKeys: true,
                getCheckboxProps: (item) => ({ disabled: !item.updatable }),
                renderCell: (_, item, __, node) => item.updatable && node,
                onChange: (keys) => setSelected(keys as string[]),
              }
            : undefined
        }
        emptyText={items.length ? undefined : $gettext('App not installed')}
        emptyAction={
          !items.length && (
            <Button type="primary" onClick={onBrowse}>
              {$gettext('Native App')}
            </Button>
          )
        }
      />
    </>
  )
}
