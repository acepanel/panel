import { Button, Result } from 'antd'
import { useNavigate } from 'react-router'

import PageContainer from '@/components/system/PageContainer'
import { $gettext } from '@/utils/gettext'

export default function NotFound() {
  const navigate = useNavigate()

  return (
    <div className="flex h-full flex-col">
      <PageContainer bare>
        <Result
          className="m-auto"
          status="404"
          title="404"
          subTitle={$gettext('Sorry, the page you visited does not exist.')}
          extra={
            <Button type="primary" onClick={() => navigate('/', { replace: true })}>
              {$gettext('Back to Home')}
            </Button>
          }
        />
      </PageContainer>
    </div>
  )
}
