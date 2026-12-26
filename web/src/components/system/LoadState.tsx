import { Skeleton } from 'antd'

import LoadError from '@/components/system/LoadError'

interface LoadStateProps {
  error: Error | null
  onRetry: () => unknown
}

/** 数据未就绪时的占位：加载中为骨架屏，失败时显示原因和重试 */
export default function LoadState({ error, onRetry }: LoadStateProps) {
  return error ? <LoadError error={error} onRetry={onRetry} /> : <Skeleton active />
}
