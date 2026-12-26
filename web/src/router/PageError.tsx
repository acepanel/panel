import { Button, Result } from 'antd'
import { useEffect } from 'react'
import { useRouteError } from 'react-router'

import { $gettext } from '@/utils/gettext'

export default function PageError() {
  const error = useRouteError()

  useEffect(() => {
    document.getElementById('loading')?.remove()
  }, [])

  return (
    <Result
      status="error"
      title={$gettext('Error')}
      subTitle={error instanceof Error ? error.message : String(error)}
      extra={<Button onClick={() => window.location.reload()}>{$gettext('Reload')}</Button>}
    />
  )
}
