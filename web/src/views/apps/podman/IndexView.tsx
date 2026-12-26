import { Flex, Segmented, Typography } from 'antd'
import { useState } from 'react'

import podman from '@/api/apps/podman'
import ClearableLog from '@/components/common/ClearableLog'
import ConfigEditorPane from '@/components/common/ConfigEditorPane'
import ServiceStatus from '@/components/common/ServiceStatus'
import ServiceUsage from '@/components/common/ServiceUsage'
import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('status')
  // 放在标签页之外，切换标签时保留所选文件
  const [configName, setConfigName] = useState('registry')

  const configFile =
    configName === 'registry'
      ? {
          queryKey: ['podman', 'registryConfig'],
          fetch: podman.registryConfig,
          save: podman.saveRegistryConfig,
          tip: $gettext(
            'This modifies the Podman registry configuration file (/etc/containers/registries.conf)',
          ),
        }
      : {
          queryKey: ['podman', 'storageConfig'],
          fetch: podman.storageConfig,
          save: podman.saveStorageConfig,
          tip: $gettext(
            'This modifies the Podman storage configuration file (/etc/containers/storage.conf)',
          ),
        }

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'status', label: $gettext('Running Status') },
        { key: 'config', label: $gettext('Main Configuration') },
        { key: 'logs', label: $gettext('Logs') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
    >
      {currentTab === 'status' && (
        <Flex vertical gap="medium">
          <ServiceStatus service="podman" />
          <Typography.Text type="secondary">
            {$gettext(
              'Podman is a daemonless container management tool. Being in a stopped state is normal and does not affect usage!',
            )}
          </Typography.Text>
          <ServiceUsage service="podman" />
        </Flex>
      )}
      {currentTab === 'config' && (
        <ConfigEditorPane {...configFile} restart>
          <Segmented
            options={[
              { label: $gettext('Registry Configuration'), value: 'registry' },
              { label: $gettext('Storage Configuration'), value: 'storage' },
            ]}
            value={configName}
            onChange={setConfigName}
          />
        </ConfigEditorPane>
      )}
      {currentTab === 'logs' && <ClearableLog service="podman" />}
    </PageContainer>
  )
}
