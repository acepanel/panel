import { focusManager, useQuery } from '@tanstack/react-query'
import { Flex, Form } from 'antd'

import setting from '@/api/panel/setting'
import DirtyLabel from '@/components/system/DirtyLabel'
import FormActions from '@/components/system/FormActions'
import LoadState from '@/components/system/LoadState'
import PageContainer from '@/components/system/PageContainer'
import { useDraft } from '@/hooks/useDraft'
import { useDraftForm, type FormDraft } from '@/hooks/useDraftForm'
import { usePageTab } from '@/hooks/usePageTab'
import { usePermissionStore, useThemeStore } from '@/stores'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import { accessUrls, confirmAccess } from './access'
import SettingBase from './SettingBase'
import SettingSafe from './SettingSafe'
import SettingUser from './SettingUser'

const settingKey = ['setting', 'list']

// 保存后不用重启面板的字段，除公网 IP 外都在“基本”标签
const liveFields = [
  'name',
  'channel',
  'offline_mode',
  'auto_update',
  'website_path',
  'backup_path',
  'backup_format',
  'project_path',
  'container_sock',
  'hidden_menu',
  'custom_logo',
  'ipdb_type',
  'ipdb_url',
  'ipdb_path',
  'public_ip',
]

const isBasic = (key: string) =>
  key === 'locale' || (key !== 'public_ip' && liveFields.includes(key))

const listFields = [
  'hidden_menu',
  'trusted_proxies',
  'bind_domain',
  'bind_ip',
  'bind_ua',
  'public_ip',
]

// 改动后访问地址或可访问的人会变
const accessFields = ['port', 'tls', 'entrance', 'bind_domain', 'bind_ip', 'bind_ua']

/** 提交的内容 */
const normalize = (values: any) => ({
  ...values,
  entrance: `/${values.entrance.trim().replace(/^\/+|\/+$/g, '')}`,
  // 空行会被当成一条限制，导致所有访问被拒绝；旧配置缺项时返回 null
  ...Object.fromEntries(listFields.map((field) => [field, (values[field] ?? []).filter(Boolean)])),
})

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('base')
  const {
    data: saved,
    error,
    refetch,
  } = useQuery({ queryKey: settingKey, queryFn: () => muteAlert(() => setting.list()) })
  const { draft } = useDraft<FormDraft>(settingKey, saved)
  const changed = draft?.changed ?? []

  const renderForm = () =>
    saved ? (
      <SettingForm tab={currentTab} saved={saved} />
    ) : (
      <LoadState error={error} onRetry={refetch} />
    )

  return (
    <PageContainer
      showFooter
      tabs={[
        {
          key: 'base',
          label: <DirtyLabel dirty={changed.some(isBasic)}>{$gettext('Basic')}</DirtyLabel>,
        },
        {
          key: 'safe',
          label: <DirtyLabel dirty={!changed.every(isBasic)}>{$gettext('Security')}</DirtyLabel>,
        },
        { key: 'user', label: $gettext('User') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
    >
      {currentTab === 'user' ? <SettingUser /> : renderForm()}
    </PageContainer>
  )
}

/** 两个标签共用一个表单，一起保存 */
function SettingForm({ tab, saved }: { tab: string; saved: any }) {
  const { formProps, original, changed, getPayload, sync, reset } = useDraftForm<any>({
    queryKey: settingKey,
    saved,
    decode: (saved) => ({ ...saved, tls: saved.tls || 'off' }),
    encode: normalize,
  })

  const save = async (next: any) => {
    const { restart } = await setting.update(next)
    // 面板可能正在重启，不重新请求
    queryClient.setQueryData(settingKey, next)
    sync(next)
    if (!restart) message.success($gettext('Saved successfully'))

    const { locale, setLocale } = useThemeStore.getState()
    if (next.locale !== locale) await setLocale(next.locale)
    useThemeStore.setState({ name: next.name, logo: next.custom_logo })
    usePermissionStore.setState({ hiddenRoutes: next.hidden_menu })

    if (restart) redirectAfterRestart(accessUrls(next, original)[0]!)
  }

  const handleSave = async () => {
    const next = getPayload()
    formProps.form.setFieldsValue(next)
    if (accessFields.some((key) => changed.includes(key))) {
      await confirmAccess(next, original, () => save(next))
    } else await save(next)
  }

  const handleObtainCert = async () => {
    await setting.obtainCert()
    message.success($gettext('Certificate refreshed successfully'))
    // 新证书立即生效，重新加载后才能确认自签名证书
    setTimeout(() => window.location.reload(), 1500)
  }

  return (
    <Form {...formProps}>
      <Flex vertical gap="medium">
        {tab === 'base' ? (
          <SettingBase />
        ) : (
          <SettingSafe
            certDirty={changed.includes('tls') || changed.includes('public_ip')}
            onCertPick={() => sync()}
            onObtainCert={handleObtainCert}
          />
        )}
      </Flex>
      <FormActions
        dirty={changed.length > 0}
        restart={changed.some((key) => !liveFields.includes(key))}
        onReset={reset}
        onSave={handleSave}
      />
    </Form>
  )
}

function redirectAfterRestart(url: string) {
  // 改了入口后轮询会被拒绝并使页面提前刷新，跳转前暂停
  focusManager.setFocused(false)
  void message.loading($gettext('Panel is restarting, page will refresh in 5 seconds'), 0)
  setTimeout(() => {
    window.location.href = url
  }, 5000)
}
