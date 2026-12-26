import { Card, Flex, Typography } from 'antd'

import grafana from '@/api/apps/grafana'
import ClearableLog from '@/components/common/ClearableLog'
import ConfigEditorPane from '@/components/common/ConfigEditorPane'
import LoadStatusTable from '@/components/common/LoadStatusTable'
import ServiceStatus from '@/components/common/ServiceStatus'
import ServiceUsage from '@/components/common/ServiceUsage'
import InfoList from '@/components/system/InfoList'
import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'

import GrafanaConfigTuneView from './GrafanaConfigTuneView'
import GrafanaDataSourcesView from './GrafanaDataSourcesView'

const dashboards = [
  { name: 'Node Exporter', ids: ['1860'] },
  { name: 'Nginx', ids: ['12708'] },
  { name: 'MySQL', ids: ['14057'] },
  { name: 'PostgreSQL', ids: ['9628'] },
  { name: 'MongoDB', ids: ['20867'] },
  { name: 'Elasticsearch', ids: ['14191'] },
  { name: 'Redis', ids: ['11835', '14091'] },
  { name: 'Memcached', ids: ['37'] },
  { name: 'Kafka', ids: ['15465'] },
  { name: 'RocketMQ', ids: ['10477'] },
]

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('status')

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'status', label: $gettext('Running Status') },
        { key: 'config', label: $gettext('Main Configuration') },
        { key: 'config-tune', label: $gettext('Parameter Tuning') },
        { key: 'datasources', label: $gettext('Data Sources') },
        { key: 'logs', label: $gettext('Logs') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
    >
      {currentTab === 'status' && (
        <Flex vertical gap="medium">
          <ServiceStatus service="grafana" />
          <RecommendedDashboards />
          <LoadStatusTable queryKey={['grafana', 'load']} fetch={grafana.load} />
          <ServiceUsage service="grafana" />
        </Flex>
      )}
      {currentTab === 'config' && (
        <ConfigEditorPane
          queryKey={['grafana', 'config']}
          fetch={grafana.config}
          save={grafana.saveConfig}
          tip={$gettext(
            'This modifies the Grafana main configuration file. If you do not understand the meaning of each parameter, please do not modify it randomly!',
          )}
          restart
        />
      )}
      {currentTab === 'config-tune' && <GrafanaConfigTuneView />}
      {currentTab === 'datasources' && <GrafanaDataSourcesView />}
      {currentTab === 'logs' && <ClearableLog service="grafana" />}
    </PageContainer>
  )
}

function RecommendedDashboards() {
  return (
    <Card title={$gettext('Recommended Dashboards')}>
      <Flex vertical gap="medium">
        <Typography.Text type="secondary">
          {$gettext('Import dashboards in Grafana via Dashboard ID:')}
        </Typography.Text>
        <InfoList
          items={dashboards.map(({ name, ids }) => [
            name,
            <Flex key={name} wrap className="gap-x-3">
              {ids.map((id) => (
                <Typography.Text key={id} copyable>
                  {id}
                </Typography.Text>
              ))}
            </Flex>,
          ])}
        />
        <Typography.Text type="secondary">
          {$gettext(
            'Go to Grafana → Dashboards → New → Import, enter the ID above and select the Prometheus data source.',
          )}
        </Typography.Text>
      </Flex>
    </Card>
  )
}
