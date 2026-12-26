import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import app from '@/api/panel/app'
import { usePagedTable } from '@/hooks/usePagedTable'
import { muteAlert } from '@/utils/http'

import { fromApp } from './items'
import ItemTable from './ItemTable'
import StoreToolbar from './StoreToolbar'
import type { App } from './types'

export default function AppView() {
  const [category, setCategory] = useState('')
  const [keyword, setKeyword] = useState('')

  const categories = useQuery({
    queryKey: ['app', 'categories'],
    queryFn: () => muteAlert(() => app.categories()),
  })
  const { items, loading, error, pagination, refresh } = usePagedTable<App>({
    queryKey: ['app', 'list', category, keyword],
    queryFn: (page, pageSize) =>
      muteAlert(() => app.list(page, pageSize, category || undefined, keyword || undefined)),
  })

  const handleRefresh = () => Promise.all([categories.refetch(), refresh()])

  return (
    <>
      <StoreToolbar
        categories={categories.data}
        category={category}
        onCategoryChange={setCategory}
        onSearch={setKeyword}
        loading={loading}
        onRefresh={handleRefresh}
      />
      <ItemTable
        show
        loading={loading}
        error={categories.error ?? error}
        onRetry={handleRefresh}
        dataSource={items.map(fromApp)}
        pagination={pagination}
      />
    </>
  )
}
