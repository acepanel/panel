import DataTable, { type DataTableProps } from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'

interface ResourceTableProps extends DataTableProps<any> {
  /** 连不上 Docker 时代替表格显示 */
  error: Error | null
  onRetry: () => unknown
}

export default function ResourceTable({ error, onRetry, ...props }: ResourceTableProps) {
  if (error) return <LoadError error={error} onRetry={onRetry} />
  return <DataTable striped {...props} />
}
