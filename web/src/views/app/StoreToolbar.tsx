import { Flex } from 'antd'
import type { ReactNode } from 'react'

import RefreshButton from '@/components/system/RefreshButton'
import SearchInput from '@/components/system/SearchInput'
import SubTabs from '@/components/system/SubTabs'
import { $gettext } from '@/utils/gettext'

import type { Category } from './types'

interface StoreToolbarProps {
  categories?: Category[] | null
  /** 空字符串为全部 */
  category: string
  onCategoryChange: (category: string) => void
  onSearch: (keyword: string) => void
  loading: boolean
  onRefresh: () => unknown
  /** 搜索前的操作按钮 */
  children?: ReactNode
}

/** 左侧分类，较多时收进“更多”，右侧操作、搜索与刷新，手机上另起一行 */
export default function StoreToolbar({
  categories,
  category,
  onCategoryChange,
  onSearch,
  loading,
  onRefresh,
  children,
}: StoreToolbarProps) {
  return (
    <Flex align="start" gap="small" className="max-md:mb-4 max-md:flex-wrap">
      <SubTabs
        className="min-w-0 flex-1 max-md:-mb-4 max-md:basis-full"
        activeKey={category}
        onChange={onCategoryChange}
        items={[
          { key: '', label: $gettext('All') },
          ...(categories ?? []).map(({ label, value }) => ({ key: value, label })),
        ]}
      />
      {children}
      <div className="max-md:flex-1">
        <SearchInput onSearch={onSearch} />
      </div>
      <RefreshButton loading={loading} onClick={onRefresh} />
    </Flex>
  )
}
