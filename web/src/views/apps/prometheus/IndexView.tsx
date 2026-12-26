import { Flex, Segmented, Typography } from 'antd'
import { useState } from 'react'

import prometheus from '@/api/apps/prometheus'
import ClearableLog from '@/components/common/ClearableLog'
import ConfigEditorPane from '@/components/common/ConfigEditorPane'
import LoadStatusTable from '@/components/common/LoadStatusTable'
import ServiceStatus from '@/components/common/ServiceStatus'
import ServiceUsage from '@/components/common/ServiceUsage'
import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'

import PrometheusConfigTuneView from './PrometheusConfigTuneView'
import PrometheusExportersView from './PrometheusExportersView'

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('status')
  // 放在标签页之外，切换标签时保留所选日志
  const [logService, setLogService] = useState('prometheus')

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'status', label: $gettext('Running Status') },
        { key: 'config', label: $gettext('Main Configuration') },
        { key: 'config-tune', label: $gettext('Parameter Tuning') },
        { key: 'alertmanager', label: $gettext('Alertmanager') },
        { key: 'exporters', label: $gettext('Exporters') },
        { key: 'logs', label: $gettext('Logs') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
    >
      {currentTab === 'status' && (
        <Flex vertical gap="medium">
          <ServiceStatus service="prometheus" />
          <Typography.Text type="secondary">
            {$gettext(
              'By default, the firewall does not allow access to the Prometheus port (9090). If you need external access, please manually open the port in the firewall settings.',
            )}
          </Typography.Text>
          <LoadStatusTable
            queryKey={['prometheus', 'load']}
            fetch={prometheus.load}
            formats={{ 0: 'time', 4: 'result' }}
          />
          <ServiceUsage service="prometheus" />
        </Flex>
      )}
      {currentTab === 'config' && (
        <ConfigEditorPane
          queryKey={['prometheus', 'config']}
          fetch={prometheus.config}
          save={prometheus.saveConfig}
          lang="yaml"
          tip={$gettext(
            'This modifies the Prometheus main configuration file. If you do not understand the meaning of each parameter, please do not modify it randomly!',
          )}
          restart
        />
      )}
      {currentTab === 'config-tune' && <PrometheusConfigTuneView />}
      {currentTab === 'alertmanager' && (
        <Flex vertical gap="medium">
          <ServiceStatus service="alertmanager" />
          <ConfigEditorPane
            queryKey={['prometheus', 'alertmanagerConfig']}
            fetch={prometheus.alertmanagerConfig}
            save={prometheus.saveAlertmanagerConfig}
            tip={$gettext(
              'Configure Alertmanager notification channels (email, webhook, Slack, etc). To enable alert rules, uncomment the rule_files section in the main configuration and create rule files in the rules directory.',
            )}
            lang="yaml"
            height="max(20rem, calc(100dvh - 28rem))"
            restart
          />
        </Flex>
      )}
      {currentTab === 'exporters' && <PrometheusExportersView />}
      {currentTab === 'logs' && (
        <ClearableLog service={logService}>
          <Segmented
            options={[
              { label: 'Prometheus', value: 'prometheus' },
              { label: $gettext('Alertmanager'), value: 'alertmanager' },
            ]}
            value={logService}
            onChange={setLogService}
          />
        </ClearableLog>
      )}
    </PageContainer>
  )
}
