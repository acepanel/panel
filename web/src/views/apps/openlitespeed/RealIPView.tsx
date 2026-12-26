import { useQuery } from '@tanstack/react-query'
import { Form, Input, Switch } from 'antd'

import openlitespeed from '@/api/apps/openlitespeed'
import FormActions from '@/components/system/FormActions'
import FormSection from '@/components/system/FormSection'
import LoadState from '@/components/system/LoadState'
import { useDraftForm } from '@/hooks/useDraftForm'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

const queryKey = ['openlitespeed', 'realIP']

interface RealIP {
  enabled: boolean
  trusted: string[] | null
}

interface RealIPModel {
  enabled: boolean
  /** 每行一个 */
  trusted: string
}

export default function RealIPView() {
  const { data, error, refetch } = useQuery<RealIP>({
    queryKey,
    queryFn: () => muteAlert(() => openlitespeed.realIP()),
  })
  if (!data) return <LoadState error={error} onRetry={refetch} />
  return <RealIPForm saved={data} />
}

const parseLines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)

function RealIPForm({ saved }: { saved: RealIP }) {
  const { formProps, changed, getPayload, sync, reset } = useDraftForm({
    queryKey,
    saved,
    decode: ({ enabled, trusted }: RealIP): RealIPModel => ({
      enabled,
      trusted: (trusted ?? []).join('\n'),
    }),
    encode: ({ enabled, trusted }) => ({ enabled, trusted: parseLines(trusted) }),
  })

  const handleSave = async () => {
    const next = getPayload()
    await openlitespeed.setRealIP(next)
    queryClient.setQueryData(queryKey, next)
    sync(next)
    message.success($gettext('Saved successfully'))
  }

  return (
    <Form {...formProps}>
      <FormSection
        description={$gettext(
          'OpenLiteSpeed reads the client IP from the X-Forwarded-For header at the server level only, so this setting applies to all websites. Fill in the trusted proxy IPs (e.g., CDN or Frp); leave it empty to trust every source [insecure].',
        )}
      >
        <Form.Item name="enabled" label={$gettext('Enable')}>
          <Switch />
        </Form.Item>
        <TrustedField />
      </FormSection>
      <FormActions dirty={changed.length > 0} onReset={reset} onSave={handleSave} />
    </Form>
  )
}

function TrustedField() {
  if (!Form.useWatch('enabled')) return null
  return (
    <Form.Item name="trusted" label={$gettext('IP Sources')}>
      <Input.TextArea
        placeholder={$gettext('One per line, e.g., 127.0.0.1 or 10.0.0.0/8')}
        autoSize={{ minRows: 3, maxRows: 10 }}
      />
    </Form.Item>
  )
}
