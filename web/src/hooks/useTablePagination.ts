import type { PaginationProps } from 'antd'

import { useResponsive } from '@/hooks/useResponsive'
import { $gettext } from '@/utils/gettext'

interface TablePaginationOptions {
  page: number
  pageSize: number
  total: number
  pageSizes?: number[]
  onChange: (page: number, pageSize: number) => void
}

/** 表格分页配置，手机上用简洁模式 */
export function useTablePagination({
  page,
  pageSize,
  total,
  pageSizes = [20, 50, 100, 200],
  onChange,
}: TablePaginationOptions): PaginationProps {
  const { isMobile } = useResponsive()

  return {
    current: page,
    pageSize,
    total,
    pageSizeOptions: pageSizes,
    simple: isMobile,
    showQuickJumper: !isMobile,
    showSizeChanger: !isMobile,
    showTotal: isMobile ? undefined : (count) => $gettext('Total: %{ count }', { count }),
    onChange,
  }
}
