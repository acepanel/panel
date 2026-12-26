import DataTable, { type DataTableProps } from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'

export interface StatTableProps extends DataTableProps<any> {
  /** 读取失败时代替表格显示 */
  error: Error | null
  onRetry: () => unknown
}

export default function StatTable({ error, onRetry, ...props }: StatTableProps) {
  if (error) return <LoadError error={error} onRetry={onRetry} />
  return <DataTable striped size="small" {...props} />
}
