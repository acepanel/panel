import { Flex } from 'antd'
import { useState, type ReactNode } from 'react'

import ConfigEditorPane from '@/components/common/ConfigEditorPane'
import LoadStatusTable from '@/components/common/LoadStatusTable'
import ServiceStatus from '@/components/common/ServiceStatus'
import ServiceUsage from '@/components/common/ServiceUsage'
import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'

import ServiceLogs from '../ServiceLogs'

interface WebServerApi {
  load?: () => Promise<any>
  config: () => Promise<string>
  saveConfig: (config: string) => Promise<unknown>
  errorLog: () => Promise<string>
  clearErrorLog: () => Promise<unknown>
}

interface WebServerIndexProps {
  api: WebServerApi
  name: string
  slug: string
  /** 缺省与 slug 相同 */
  service?: string
  /** 主配置的语法 */
  lang: string
  /** 接在主配置后面 */
  tabs?: { key: string; label: string; children: ReactNode }[]
}

/** Web 服务器应用页，各服务器特有的标签由 tabs 传入 */
export default function WebServerIndex({
  api,
  name,
  slug,
  service = slug,
  lang,
  tabs = [],
}: WebServerIndexProps) {
  const [currentTab, setCurrentTab] = usePageTab('status')
  // 放在标签页之外，切换标签时保留所选日志
  const [isErrorLog, setIsErrorLog] = useState(false)

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'status', label: $gettext('Running Status') },
        { key: 'config', label: $gettext('Main Configuration') },
        ...tabs.map(({ key, label }) => ({ key, label })),
        { key: 'logs', label: $gettext('Logs') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
    >
      {currentTab === 'status' && (
        <Flex vertical gap="medium">
          <ServiceStatus service={service} showReload />
          {api.load && <LoadStatusTable queryKey={[slug, 'load']} fetch={api.load} />}
          <ServiceUsage service={service} />
        </Flex>
      )}
      {currentTab === 'config' && (
        <ConfigEditorPane
          queryKey={[slug, 'config']}
          fetch={api.config}
          save={api.saveConfig}
          tip={$gettext(
            'This modifies the %{ name } main configuration file. If you do not understand the meaning of each parameter, please do not modify it randomly!',
            { name },
          )}
          lang={lang}
        />
      )}
      {tabs.find(({ key }) => key === currentTab)?.children}
      {currentTab === 'logs' && (
        <ServiceLogs
          service={service}
          fileLabel={$gettext('Error Logs')}
          queryKey={[slug, 'errorLog']}
          fetchPath={api.errorLog}
          clearFile={api.clearErrorLog}
          isFile={isErrorLog}
          onFileChange={setIsErrorLog}
        />
      )}
    </PageContainer>
  )
}
