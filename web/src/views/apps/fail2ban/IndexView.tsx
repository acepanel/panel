import { useQuery } from '@tanstack/react-query'
import { Flex, Form, Input } from 'antd'

import fail2ban from '@/api/apps/fail2ban'
import ClearableLog from '@/components/common/ClearableLog'
import ServiceStatus from '@/components/common/ServiceStatus'
import FormActions from '@/components/system/FormActions'
import FormSection from '@/components/system/FormSection'
import LoadState from '@/components/system/LoadState'
import PageContainer from '@/components/system/PageContainer'
import { useDraft } from '@/hooks/useDraft'
import { usePageTab } from '@/hooks/usePageTab'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import JailsView from './JailsView'

const whitelistKey = ['fail2ban', 'whitelist']

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('jails')

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'jails', label: $gettext('Rule Management') },
        { key: 'whitelist', label: $gettext('IP Whitelist') },
        { key: 'logs', label: $gettext('Logs') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
    >
      {currentTab === 'jails' && (
        <Flex vertical gap="medium">
          <ServiceStatus service="fail2ban" showReload />
          <JailsView />
        </Flex>
      )}
      {currentTab === 'whitelist' && <Whitelist />}
      {currentTab === 'logs' && <ClearableLog service="fail2ban" />}
    </PageContainer>
  )
}

function Whitelist() {
  const { data, error, refetch } = useQuery({
    queryKey: whitelistKey,
    queryFn: () => muteAlert(() => fail2ban.whitelist()),
  })

  // 白名单可以为空
  if (data === undefined) return <LoadState error={error} onRetry={refetch} />
  return <WhitelistForm initial={data} />
}

function WhitelistForm({ initial }: { initial: string }) {
  const { draft, setDraft, getDraft } = useDraft<string>(whitelistKey, initial)
  const content = draft ?? initial

  const handleSave = async () => {
    // 配置项只占一行，换行和空格也当作分隔
    const next = content
      .split(/[\s,，]+/)
      .filter(Boolean)
      .join(',')
    await fail2ban.setWhitelist(next)
    // 保留保存期间的新修改
    const latest = getDraft()
    setDraft(latest === content ? undefined : latest, next)
    queryClient.setQueryData(whitelistKey, next)
    message.success($gettext('Saved successfully'))
  }

  return (
    <>
      <FormSection>
        <Form.Item
          layout="vertical"
          label={$gettext('IP Whitelist')}
          htmlFor="whitelist"
          extra={$gettext('IP whitelist, separated by commas')}
          className="col-span-full"
        >
          <Input.TextArea
            id="whitelist"
            autoSize={{ minRows: 6 }}
            value={content}
            onChange={(e) => setDraft(e.target.value === initial ? undefined : e.target.value)}
          />
        </Form.Item>
      </FormSection>
      <FormActions
        dirty={content !== initial}
        resetText={$gettext('Discard')}
        onReset={() => setDraft(undefined)}
        onSave={handleSave}
      />
    </>
  )
}
