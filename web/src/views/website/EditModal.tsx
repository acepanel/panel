import { useQuery } from '@tanstack/react-query'
import { Form, Spin, Tabs } from 'antd'
import {
  useCallback,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type Ref,
  type SetStateAction,
} from 'react'
import { flushSync } from 'react-dom'

import home from '@/api/panel/home'
import website from '@/api/panel/website'
import AppModal from '@/components/system/AppModal'
import LoadState from '@/components/system/LoadState'
import ModalFooter from '@/components/system/ModalFooter'
import { usePx } from '@/design/scale'
import { useAsyncPending } from '@/hooks/useAsyncPending'
import { useListEditor, type SetList } from '@/hooks/useListEditor'
import { confirmDiscard } from '@/utils/confirm'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'
import { webserverFeatures } from '@/utils/webserver'

import AdvancedTab from './edit/AdvancedTab'
import BasicTab from './edit/BasicTab'
import CustomConfigCard, { CustomConfigSummary } from './edit/CustomConfigCard'
import HttpsTab from './edit/HttpsTab'
import ListenTab from './edit/ListenTab'
import LogTab from './edit/LogTab'
import ProxyCard, { ProxySummary } from './edit/ProxyCard'
import RedirectCard, { RedirectSummary } from './edit/RedirectCard'
import RewriteTab from './edit/RewriteTab'
import RuleList from './edit/RuleList'
import {
  isAuthPathMissing,
  isServersMissing,
  newCustomConfig,
  newProxy,
  newRedirect,
  newUpstream,
  toDraft,
  toPayload,
  type WebsiteSetting,
} from './edit/setting'
import UpstreamCard, { UpstreamSummary } from './edit/UpstreamCard'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  site: { id: number; name: string }
  /** 打开时停在哪个标签，缺省为域名和监听 */
  initialTab?: string
}

interface EditorHandle {
  /** 有未保存的修改时先询问，得到 false 时不关闭 */
  beforeClose: () => Promise<boolean>
}

export default function EditModal({ open, onOpenChange, site, initialTab }: Props) {
  const editor = useRef<EditorHandle>(null)

  const handleCancel = async () => {
    // 配置读取完之前没有编辑器
    if (!editor.current || (await editor.current.beforeClose())) onOpenChange(false)
  }

  return (
    <AppModal
      open={open}
      onOpenChange={() => void handleCancel()}
      size="lg"
      fill
      title={$gettext('Edit Website - %{ name }', { name: site.name })}
    >
      <Content
        ref={editor}
        id={site.id}
        initialTab={initialTab}
        onCancel={() => void handleCancel()}
      />
    </AppModal>
  )
}

interface ContentProps {
  ref: Ref<EditorHandle>
  id: number
  initialTab?: string
  onCancel: () => void
}

function Content(props: ContentProps) {
  const { id } = props
  const config = useQuery({
    queryKey: ['website', 'config', id],
    queryFn: () => muteAlert(() => website.config(id)),
    // 标签页重新显示时不重取，保留未保存的修改
    refetchOnMount: false,
  })
  const environment = useQuery({
    queryKey: ['home', 'installedEnvironment'],
    queryFn: () => muteAlert(() => home.installedEnvironment()),
  })
  // 保存后没能重新读取时，旧配置不能再编辑
  const error = config.error ?? (environment.data ? null : environment.error)
  if (error || !config.data || !environment.data) {
    return (
      <LoadState
        error={error}
        onRetry={() =>
          Promise.all([config, environment].map((query) => query.error && query.refetch()))
        }
      />
    )
  }

  const reload = async () => {
    void queryClient.invalidateQueries({ queryKey: ['website', 'list'] })
    void queryClient.invalidateQueries({ queryKey: ['website', 'config', id] })
    void queryClient.invalidateQueries({ queryKey: ['cert', 'certs'] })
    // 等待上面触发的同一次请求
    return (await config.refetch({ cancelRefetch: false })).data
  }

  return (
    // 放在草稿外层，输入时不会整表重渲染
    <Form layout="vertical">
      <Editor
        {...props}
        config={config.data}
        environment={environment.data}
        fetching={config.isFetching}
        reload={reload}
      />
    </Form>
  )
}

type ListKey = 'upstreams' | 'proxies' | 'redirects' | 'custom_configs'

/** 草稿中一个列表的编辑操作，引用稳定 */
function useDraftList<K extends ListKey>(
  setSetting: Dispatch<SetStateAction<WebsiteSetting>>,
  key: K,
) {
  type Item = WebsiteSetting[K][number]
  const setList = useCallback<SetList<Item>>(
    (update) => setSetting((prev) => ({ ...prev, [key]: update(prev[key] as Item[]) })),
    [setSetting, key],
  )
  return useListEditor(setList)
}

interface EditorProps extends ContentProps {
  config: any
  environment: any
  fetching: boolean
  /** 重新读取配置，并刷新用到它的列表 */
  reload: () => Promise<any>
}

// 保存时没有证书就不能开启 HTTPS
const httpsKeys = ['ssl', 'hsts', 'ocsp', 'http_redirect', 'ssl_protocols'] as const

function Editor({
  ref,
  id,
  initialTab = 'listen',
  config,
  environment,
  fetching,
  reload,
  onCancel,
}: EditorProps) {
  const px = usePx()
  const [current, setCurrent] = useState(initialTab)
  // 与 saved 不同即有未保存的修改
  const [saved, setSaved] = useState(() => toDraft(config))
  const [setting, setSetting] = useState(saved)

  const [opened, setOpened] = useState<Record<string, boolean>>({})
  const [preset, setPreset] = useState<string>()
  const [logSource, setLogSource] = useState('access')
  const [showErrors, setShowErrors] = useState(false)
  const [busy, run] = useAsyncPending()

  const upstreams = useDraftList(setSetting, 'upstreams')
  const proxies = useDraftList(setSetting, 'proxies')
  const redirects = useDraftList(setSetting, 'redirects')
  const customConfigs = useDraftList(setSetting, 'custom_configs')
  const upstreamNames = useMemo(
    () => setting.upstreams.map((upstream) => upstream.name),
    [setting.upstreams],
  )

  const features = webserverFeatures(environment.webserver)
  const patch = (next: Partial<WebsiteSetting>) => setSetting((prev) => ({ ...prev, ...next }))

  const isDirty = () => setting !== saved && JSON.stringify(setting) !== JSON.stringify(saved)

  /** 上游服务器或基本认证的目录没填时切过去标出，得到 false */
  const validate = () => {
    const incomplete = setting.upstreams.filter(isServersMissing)
    if (incomplete.length === 0 && !setting.basic_auth.some(isAuthPathMissing)) return true
    flushSync(() => {
      setShowErrors(true)
      setCurrent(incomplete.length > 0 ? 'upstreams' : 'advanced')
      setOpened((prev) => ({
        ...prev,
        ...Object.fromEntries(incomplete.map(({ _id }) => [_id, true])),
      }))
    })
    document.querySelector<HTMLElement>('.ant-form-item-has-error :is(input, button)')?.focus()
    return false
  }

  const save = async (next: WebsiteSetting) => {
    await website.saveConfig(id, toPayload(next, features))
    setSaved(next)
    setShowErrors(false)
  }

  /** keep 为重新读取后仍要留在草稿里的修改 */
  const refresh = async (keep?: Partial<WebsiteSetting>) => {
    const next = toDraft(await reload(), setting)
    setSaved(next)
    setSetting({ ...next, ...keep })
  }

  const handleSave = async () => {
    if (!validate()) return false
    await run(async () => {
      await save(setting)
      message.success($gettext('Saved successfully'))
      await refresh()
    })
  }

  useImperativeHandle(ref, () => ({
    beforeClose: async () =>
      !isDirty() || (await confirmDiscard({ onSave: handleSave })) !== 'cancel',
  }))

  /** 直接改动后端配置的操作，先保存草稿，结束后重新读取 */
  const runAfterSave = async (action: () => Promise<unknown>) => {
    if (!validate()) return
    await run(async () => {
      let keep: Partial<WebsiteSetting> | undefined
      if (isDirty()) {
        // 没有证书时开不了 HTTPS，先保存其余修改
        if (setting.ssl && !saved.ssl && !(setting.ssl_cert && setting.ssl_key)) {
          keep = Object.fromEntries(
            httpsKeys
              .filter((key) => setting[key] !== saved[key])
              .map((key) => [key, setting[key]]),
          )
        }
        await save(keep ? { ...setting, ssl: false } : setting)
      }
      try {
        await action()
      } finally {
        await refresh(keep)
      }
    })
  }

  const handleSwitchType = (target: { type: string; php: number; proxy: string }) =>
    runAfterSave(async () => {
      await website.switchType(id, target)
      message.success($gettext('Website type switched successfully'))
    })

  const handleReset = () =>
    run(async () => {
      await website.resetConfig(id)
      message.success($gettext('Reset successfully'))
      await refresh()
    })

  const handleIssue = (dnsId?: number) =>
    runAfterSave(async () => {
      const close = message.loading($gettext('Please wait...'), 0)
      try {
        await website.obtainCert(id, dnsId)
      } finally {
        close()
      }
      message.success($gettext('Issued successfully'))
    })

  const logs = [
    { value: 'access', label: $gettext('Access Log'), path: setting.access_log },
    { value: 'error', label: $gettext('Error Log'), path: setting.error_log },
  ].filter(({ path }) => path && path !== 'off')

  const tabProps = { setting, patch, features }
  const expansion = { opened, onOpenedChange: setOpened }

  const tabs = [
    {
      key: 'listen',
      label: $gettext('Domain & Listening'),
      children: <ListenTab {...tabProps} />,
    },
    {
      key: 'https',
      label: 'HTTPS',
      children: <HttpsTab {...tabProps} savedCert={saved.ssl_cert} onIssue={handleIssue} />,
    },
    {
      key: 'basic',
      label: $gettext('Basic Settings'),
      children: <BasicTab {...tabProps} phpOptions={environment.php} />,
    },
    setting.type === 'php' && {
      key: 'rewrite',
      label: $gettext('Rewrite'),
      children: <RewriteTab {...tabProps} preset={preset} onPresetChange={setPreset} />,
    },
    {
      key: 'proxies',
      label: $gettext('Proxies'),
      children: (
        <RuleList
          {...expansion}
          items={setting.proxies}
          editor={proxies}
          emptyText={$gettext('No proxy rules configured')}
          addText={$gettext('Add Proxy Rule')}
          onCreate={newProxy}
          summary={(item) => <ProxySummary value={item} />}
        >
          {(item) => (
            <ProxyCard
              value={item}
              editor={proxies}
              features={features}
              upstreamNames={upstreamNames}
            />
          )}
        </RuleList>
      ),
    },
    {
      key: 'upstreams',
      label: $gettext('Upstreams'),
      children: (
        <RuleList
          {...expansion}
          items={setting.upstreams}
          editor={upstreams}
          emptyText={$gettext('No upstreams configured')}
          addText={$gettext('Add Upstream')}
          onCreate={() => newUpstream(setting, features)}
          summary={(item) => <UpstreamSummary value={item} />}
        >
          {(item) => (
            <UpstreamCard
              value={item}
              editor={upstreams}
              features={features}
              showErrors={showErrors}
            />
          )}
        </RuleList>
      ),
    },
    {
      key: 'redirects',
      label: $gettext('Redirects'),
      children: (
        <RuleList
          {...expansion}
          items={setting.redirects}
          editor={redirects}
          emptyText={$gettext('No redirect rules configured')}
          addText={$gettext('Add Redirect Rule')}
          onCreate={newRedirect}
          summary={(item) => <RedirectSummary value={item} />}
        >
          {(item) => <RedirectCard value={item} editor={redirects} features={features} />}
        </RuleList>
      ),
    },
    {
      key: 'advanced',
      label: $gettext('Advanced Settings'),
      children: (
        <AdvancedTab
          {...tabProps}
          showErrors={showErrors}
          phpOptions={environment.php}
          onSwitchType={handleSwitchType}
          onReset={handleReset}
        />
      ),
    },
    {
      key: 'custom_configs',
      label: $gettext('Custom Configs'),
      children: (
        <RuleList
          {...expansion}
          items={setting.custom_configs}
          editor={customConfigs}
          emptyText={$gettext('No custom configs')}
          addText={$gettext('Add Custom Config')}
          onCreate={() => newCustomConfig(setting.custom_configs.length + 1)}
          summary={(item) => <CustomConfigSummary value={item} />}
        >
          {(item) => <CustomConfigCard value={item} editor={customConfigs} features={features} />}
        </RuleList>
      ),
    },
    logs.length > 0 && {
      key: 'log',
      label: $gettext('Logs'),
      children: <LogTab logs={logs} source={logSource} onSourceChange={setLogSource} />,
    },
  ].filter((tab) => !!tab)

  return (
    <Spin spinning={busy || fetching}>
      <Tabs
        destroyOnHidden
        more={{ trigger: ['click'] }}
        tabBarGutter={px(20)}
        activeKey={current}
        onChange={setCurrent}
        items={tabs}
      />
      <ModalFooter onOk={handleSave} onCancel={onCancel} />
    </Spin>
  )
}
