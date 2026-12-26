import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import environment from '@/api/panel/environment'
import { muteAlert } from '@/utils/http'

import { fromEnvironment } from './items'
import ItemTable from './ItemTable'
import StoreToolbar from './StoreToolbar'
import type { Environment } from './types'

export default function EnvironmentView() {
  const [type, setType] = useState('')
  const [keyword, setKeyword] = useState('')

  const types = useQuery({
    queryKey: ['environment', 'types'],
    queryFn: () => muteAlert(() => environment.types()),
  })
  const { data, error, isFetching, refetch } = useQuery<Environment[] | null>({
    queryKey: ['environment', 'list', type, keyword],
    queryFn: () => muteAlert(() => environment.list(type || undefined, keyword || undefined)),
    placeholderData: keepPreviousData,
  })

  const handleRefresh = () => Promise.all([types.refetch(), refetch()])

  return (
    <>
      <StoreToolbar
        categories={types.data}
        category={type}
        onCategoryChange={setType}
        onSearch={setKeyword}
        loading={isFetching}
        onRefresh={handleRefresh}
      />
      <ItemTable
        loading={isFetching}
        error={types.error ?? error}
        onRetry={handleRefresh}
        dataSource={data?.map(fromEnvironment)}
      />
    </>
  )
}
