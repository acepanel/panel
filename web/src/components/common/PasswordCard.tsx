import { useQuery, type QueryKey } from '@tanstack/react-query'
import { Card } from 'antd'

import FormSection from '@/components/system/FormSection'
import LoadState from '@/components/system/LoadState'
import SaveField from '@/components/system/SaveField'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import PasswordInput from './PasswordInput'

interface PasswordCardProps {
  queryKey: QueryKey
  title: string
  tip: string
  /** 须同步发起请求，失败时在卡片内显示原因 */
  fetch: () => Promise<string>
  save: (password: string) => Promise<unknown>
  /** 保存后会重启服务 */
  restart?: boolean
}

export default function PasswordCard({
  queryKey,
  title,
  tip,
  fetch,
  save,
  restart,
}: PasswordCardProps) {
  const { data, error, refetch } = useQuery({ queryKey, queryFn: () => muteAlert(() => fetch()) })

  const handleSave = async (password: string) => {
    await save(password)
    queryClient.setQueryData(queryKey, password)
    message.success($gettext('Saved successfully'))
  }

  if (data === undefined) {
    return (
      <Card title={title}>
        <LoadState error={error} onRetry={refetch} />
      </Card>
    )
  }

  return (
    <FormSection>
      <SaveField label={title} extra={tip} saved={data} restart={restart} onSave={handleSave}>
        <PasswordInput />
      </SaveField>
    </FormSection>
  )
}
