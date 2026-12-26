import { Alert } from 'antd'

import AppButton from '@/components/system/AppButton'
import { $gettext } from '@/utils/gettext'

interface LoadErrorProps {
  error: Error
  onRetry: () => unknown
}

/** 连不上服务器等读取失败的原因，代替内容显示 */
export default function LoadError({ error, onRetry }: LoadErrorProps) {
  return (
    <Alert
      showIcon
      type="error"
      title={<div className="break-words whitespace-pre-wrap">{error.message}</div>}
      action={
        <AppButton size="small" onClick={() => onRetry()}>
          {$gettext('Retry')}
        </AppButton>
      }
    />
  )
}
