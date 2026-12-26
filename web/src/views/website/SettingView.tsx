import { useQuery } from '@tanstack/react-query'
import { Flex, Form, InputNumber, Segmented, Select, Switch } from 'antd'
import { useState, type ReactNode } from 'react'

import home from '@/api/panel/home'
import website from '@/api/panel/website'
import CommonEditor from '@/components/common/CommonEditor'
import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import DirtyLabel from '@/components/system/DirtyLabel'
import FormActions from '@/components/system/FormActions'
import FormSection from '@/components/system/FormSection'
import LoadState from '@/components/system/LoadState'
import SubTabs from '@/components/system/SubTabs'
import { useDraft } from '@/hooks/useDraft'
import { useDraftForm } from '@/hooks/useDraftForm'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'
import { webserverFeatures, type WebServerFeatures } from '@/utils/webserver'

import { tlsVersionOptions } from './tlsVersions'

const configKey = ['website', 'defaultConfig']
const siteKey = ['website', 'defaultSite']
const statKey = ['website', 'statSetting']
const draftKey = (name: string) => ['website', 'setting', name]

export default function SettingView() {
  const environment = useQuery({
    queryKey: ['home', 'installedEnvironment'],
    queryFn: () => muteAlert(() => home.installedEnvironment()),
  })
  const configQuery = useQuery({
    queryKey: configKey,
    queryFn: () => muteAlert(() => website.defaultConfig()),
  })
  const siteQuery = useQuery({
    queryKey: siteKey,
    queryFn: () => muteAlert(() => website.defaultSite()),
  })
  const websites = useQuery({
    queryKey: ['website', 'list', 'all', 1, 10000],
    queryFn: () => muteAlert(() => website.list('all', 1, 10000)),
  })
  const stat = useQuery({
    queryKey: statKey,
    queryFn: () => muteAlert(() => website.statSetting()),
  })
  if (!environment.data) {
    return <LoadState error={environment.error} onRetry={environment.refetch} />
  }

  const features = webserverFeatures(environment.data.webserver)
  const config = configQuery.data
  const site = siteQuery.data
  const general = config &&
    site && {
      id: site.id,
      tls_versions: config.tls_versions,
      listen_ipv6: config.listen_ipv6,
    }
  const pages = config && { index: config.index, stop: config.stop, not_found: config.not_found }

  return (
    <SubTabs
      items={[
        {
          key: 'general',
          label: <PaneLabel name="general" initial={general} text={$gettext('General')} />,
          // 网站名称齐了再显示，避免出现编号
          children:
            general && websites.data ? (
              <GeneralPane
                config={config}
                initial={general}
                websites={websites.data.items ?? []}
                features={features}
              />
            ) : (
              <LoadState
                error={configQuery.error ?? siteQuery.error ?? websites.error}
                onRetry={() =>
                  Promise.all(
                    [configQuery, siteQuery, websites].map(
                      (query) => query.error && query.refetch(),
                    ),
                  )
                }
              />
            ),
        },
        {
          key: 'pages',
          label: <PaneLabel name="pages" initial={pages} text={$gettext('Default Page')} />,
          children: pages ? (
            <PagesPane config={config} initial={pages} />
          ) : (
            <LoadState error={configQuery.error} onRetry={configQuery.refetch} />
          ),
        },
        features.stat && {
          key: 'stat',
          label: <PaneLabel name="stat" initial={stat.data} text={$gettext('Statistics')} />,
          children: stat.data ? (
            <StatPane initial={stat.data} />
          ) : (
            <LoadState error={stat.error} onRetry={stat.refetch} />
          ),
        },
      ]}
    />
  )
}

/** 切到别的标签后仍能看出有未保存的修改 */
function PaneLabel({ name, initial, text }: { name: string; initial: unknown; text: string }) {
  const { draft } = useDraft(draftKey(name), initial)
  return <DirtyLabel dirty={!!draft}>{text}</DirtyLabel>
}

/** 接口须提交整份配置，values 为其中改过的字段 */
const saveDefaultConfig = async (config: any, values: Record<string, any>) => {
  const next = { ...config, ...values }
  await website.saveDefaultConfig(next)
  queryClient.setQueryData(configKey, next)
}

interface PaneProps {
  config: any
  initial: Record<string, any>
}

interface GeneralPaneProps extends PaneProps {
  websites: any[]
  features: WebServerFeatures
}

function GeneralPane({ config, initial, websites, features }: GeneralPaneProps) {
  const handleSave = async ({ id, ...values }: any, changed: string[]) => {
    if (changed.includes('id')) await website.saveDefaultSite(id)
    if (changed.some((key) => key !== 'id')) await saveDefaultConfig(config, values)
    queryClient.setQueryData(siteKey, { id })
  }

  return (
    <SettingForm name="general" initial={initial} onSave={handleSave}>
      <FormSection>
        {features.defaultSite && (
          <Form.Item
            name="id"
            label={$gettext('Default Site')}
            extra={$gettext(
              'The default site handles requests that do not match any website domain, such as direct access via IP address. By default, the panel built-in page is displayed.',
            )}
          >
            <Select
              showSearch={{ optionFilterProp: 'label' }}
              options={[
                { label: $gettext('Built-in default page'), value: 0 },
                ...websites.map(({ id, name }) => ({ label: name, value: id })),
              ]}
            />
          </Form.Item>
        )}
        <Form.Item
          name="tls_versions"
          label={$gettext('Default TLS Version')}
          rules={[{ required: true }]}
          extra={
            <>
              {$gettext(
                'Modifying the default TLS version will affect all newly created websites. Existing websites will not be affected.',
              )}{' '}
              {$gettext(
                'Please adjust the settings carefully, improper configuration may lead to website inaccessible.',
              )}
            </>
          }
        >
          <Select
            mode="multiple"
            showSearch={{ optionFilterProp: 'label' }}
            options={tlsVersionOptions(features.tlsVersions)}
          />
        </Form.Item>
        {features.ipv6Listen && (
          <Form.Item
            name="listen_ipv6"
            label={$gettext('Listen IPv6')}
            extra={$gettext(
              'When enabled, new websites will listen on IPv6 for all configured ports.',
            )}
          >
            <Switch />
          </Form.Item>
        )}
      </FormSection>
    </SettingForm>
  )
}

function PagesPane({ config, initial }: PaneProps) {
  const [page, setPage] = useState('index')

  const pages = [
    { value: 'index', label: $gettext('Default Page') },
    { value: 'stop', label: $gettext('Stop Page') },
    { value: 'not_found', label: $gettext('404 Page') },
  ]

  return (
    <SettingForm
      name="pages"
      initial={initial}
      onSave={(values) => saveDefaultConfig(config, values)}
    >
      {(changed, save) => (
        <>
          <Segmented
            className="mb-4"
            value={page}
            onChange={setPage}
            options={pages.map(({ value, label }) => ({
              value,
              label: <DirtyLabel dirty={changed.includes(value)}>{label}</DirtyLabel>,
            }))}
          />
          {/* 切换时重建编辑器，撤销记录不混在一起 */}
          <Form.Item key={page} name={page} className="mb-0">
            <CommonEditor lang="html" onSave={changed.length > 0 ? save : undefined} />
          </Form.Item>
        </>
      )}
    </SettingForm>
  )
}

function StatPane({ initial }: Pick<PaneProps, 'initial'>) {
  const handleSave = async (values: any) => {
    await website.saveStatSetting(values)
    queryClient.setQueryData(statKey, values)
  }

  const handleClear = async () => {
    await website.statClear()
    // 统计页会先显示上次的数据
    queryClient.removeQueries({ queryKey: ['website'], type: 'inactive' })
    message.success($gettext('Cleared successfully'))
  }

  const number = (name: string, label: string, min: number, max: number, step: number) => (
    <Form.Item name={name} label={label} rules={[{ required: true }]}>
      <InputNumber className="w-full" min={min} max={max} step={step} />
    </Form.Item>
  )

  return (
    <SettingForm name="stat" initial={initial} onSave={handleSave}>
      <Flex vertical gap="medium">
        <FormSection>
          {number('days', $gettext('Data Retention Days'), 1, 365, 1)}
          <Form.Item name="body_enabled" label={$gettext('Record Request Body')}>
            <Switch />
          </Form.Item>
          <Form.Item label={$gettext('Clear Data')}>
            <ConfirmDialog
              type="danger"
              countdown={5}
              placement="topLeft"
              title={$gettext('Are you sure you want to clear all statistics data?')}
              content={$gettext(
                'The statistics and error records of all websites will be deleted and cannot be recovered.',
              )}
              okText={$gettext('Clear')}
              onConfirm={handleClear}
            >
              <AppButton danger>{$gettext('Clear')}</AppButton>
            </ConfirmDialog>
          </Form.Item>
        </FormSection>
        <FormSection
          title={$gettext('Resource Limits')}
          description={$gettext(
            'Modifications to the limits below will take effect after restarting the panel.',
          )}
        >
          {number('err_buf_max', $gettext('Error Buffer Max Size'), 100, 1000000, 1000)}
          {number('uv_max_keys', $gettext('UV Max Keys'), 1000, 100000000, 100000)}
          {number('ip_max_keys', $gettext('IP Max Keys'), 1000, 100000000, 100000)}
          {number('detail_max_keys', $gettext('Detail Max Keys'), 1000, 100000000, 10000)}
        </FormSection>
      </Flex>
    </SettingForm>
  )
}

interface SettingFormProps {
  /** 同 PaneLabel 的 name */
  name: string
  initial: Record<string, any>
  /** 保存后须把新值写回查询缓存 */
  onSave: (values: any, changed: string[]) => Promise<void>
  children: ReactNode | ((changed: string[], save: () => Promise<void>) => ReactNode)
}

/** 未保存的修改切换标签和页面后仍在 */
function SettingForm({ name, initial, onSave, children }: SettingFormProps) {
  const { formProps, changed, getValues, sync, reset } = useDraftForm({
    queryKey: draftKey(name),
    saved: initial,
  })

  const handleSave = async () => {
    const values = getValues()
    await onSave(values, changed)
    sync(values)
    message.success($gettext('Saved successfully'))
  }

  return (
    <Form {...formProps}>
      {typeof children === 'function' ? children(changed, handleSave) : children}
      <FormActions
        dirty={changed.length > 0}
        count={changed.length}
        onReset={reset}
        onSave={handleSave}
      />
    </Form>
  )
}
