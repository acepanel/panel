import { useQuery, type QueryKey } from '@tanstack/react-query'
import { Card, Form, Input, Radio, Select } from 'antd'

import GroupForm from '@/components/system/GroupForm'
import LoadState from '@/components/system/LoadState'
import { useResponsive } from '@/hooks/useResponsive'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

interface CertValue {
  mode: string
  cert: string
  key: string
}

interface AppCertCardProps {
  queryKey: QueryKey
  /** 须同步发起请求，失败时在卡片内显示原因 */
  fetch: () => Promise<CertValue>
  save: (value: CertValue) => Promise<unknown>
  onSaved?: () => void
}

export default function AppCertCard({ queryKey, fetch, ...props }: AppCertCardProps) {
  const { data, error, refetch } = useQuery({ queryKey, queryFn: () => muteAlert(() => fetch()) })

  if (data) return <CertForm queryKey={queryKey} initial={data} {...props} />
  return (
    <Card title={$gettext('Access Certificate')}>
      <LoadState error={error} onRetry={refetch} />
    </Card>
  )
}

interface CertFormProps extends Pick<AppCertCardProps, 'queryKey' | 'save' | 'onSaved'> {
  initial: CertValue
}

function CertForm({ queryKey, initial, save, onSaved }: CertFormProps) {
  const { isMobile } = useResponsive()

  const options = [
    { label: $gettext('Follow Panel Certificate'), value: 'panel' },
    { label: $gettext('Custom Certificate'), value: 'custom' },
  ]

  const handleSave = async (value: CertValue) => {
    await save(value)
    void queryClient.invalidateQueries({ queryKey })
    message.success($gettext('Saved successfully'))
    onSaved?.()
  }

  return (
    <GroupForm
      title={$gettext('Access Certificate')}
      description={$gettext(
        'The certificate used to access this app over HTTPS. When following the panel certificate it is kept in sync automatically, and the app stays on HTTP while HTTPS is disabled for the panel.',
      )}
      saved={initial}
      onSave={handleSave}
    >
      <Form.Item name="mode" className="col-span-full">
        {/* 按钮组在手机上放不下 */}
        {isMobile ? (
          <Select options={options} />
        ) : (
          <Radio.Group optionType="button" options={options} />
        )}
      </Form.Item>
      <CustomFields />
    </GroupForm>
  )
}

function CustomFields() {
  const mode = Form.useWatch('mode')
  if (mode !== 'custom') return null

  return (
    <>
      <Form.Item name="cert" label={$gettext('Certificate')} rules={[{ required: true }]}>
        <Input.TextArea className="font-mono" autoSize={{ minRows: 8, maxRows: 12 }} />
      </Form.Item>
      <Form.Item name="key" label={$gettext('Private Key')} rules={[{ required: true }]}>
        <Input.TextArea className="font-mono" autoSize={{ minRows: 8, maxRows: 12 }} />
      </Form.Item>
    </>
  )
}
