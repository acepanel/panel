import { DownOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { Button, Dropdown, Flex, Form, Input, Select, Switch } from 'antd'

import docker from '@/api/apps/docker'
import DynamicTags from '@/components/common/DynamicTags'
import PathPicker from '@/components/common/PathPicker'
import FormActions from '@/components/system/FormActions'
import FormSection from '@/components/system/FormSection'
import LoadState from '@/components/system/LoadState'
import { useDraftForm } from '@/hooks/useDraftForm'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { toOptions } from '@/utils/options'
import { queryClient } from '@/utils/query'

import { confirmRestart } from './confirmRestart'

const queryKey = ['docker', 'settings']

const fromSettings = (data: any): Record<string, any> => ({
  // 页面上没有的项也要随保存提交，否则会被后端删除
  ...data,
  'registry-mirrors': data['registry-mirrors'] ?? [],
  'insecure-registries': data['insecure-registries'] ?? [],
  'live-restore': data['live-restore'] ?? false,
  'log-driver': data['log-driver'] || 'json-file',
  'log-opts': { 'max-size': '', 'max-file': '', ...data['log-opts'] },
  'cgroup-driver': data['cgroup-driver'] ?? '',
  hosts: data.hosts ?? [],
  'data-root': data['data-root'] ?? '',
  'storage-driver': data['storage-driver'] ?? '',
  dns: data.dns ?? [],
  'firewall-backend': data['firewall-backend'] ?? '',
  'ip-forward': data['ip-forward'] ?? true,
  ipv6: data.ipv6 ?? false,
  bip: data.bip ?? '',
})

export default function DockerConfigTuneView() {
  const { data, error, refetch } = useQuery({
    queryKey,
    queryFn: () => muteAlert(() => docker.settings()),
  })
  if (!data) return <LoadState error={error} onRetry={refetch} />
  return <SettingsForm saved={data} />
}

function SettingsForm({ saved }: { saved: any }) {
  const { formProps, changed, getValues, sync, reset } = useDraftForm({
    queryKey,
    saved,
    decode: fromSettings,
  })
  const { form } = formProps

  const handleSave = async () => {
    if (!(await confirmRestart())) return false
    const values = getValues()
    await docker.updateSettings(values)
    queryClient.setQueryData(queryKey, values)
    sync(values)
    void queryClient.invalidateQueries({ queryKey: ['systemctl', 'status', 'docker'] })
    message.success($gettext('Saved successfully'))
  }

  const handleAddMirror = (url: string) => {
    const mirrors: string[] = form.getFieldValue('registry-mirrors')
    form.setFieldValue('registry-mirrors', [...new Set([...mirrors, url])])
    sync()
  }

  return (
    <Form {...formProps}>
      <Flex vertical gap="medium">
        <RegistrySection onAddMirror={handleAddMirror} />
        <LogSection />
        <RuntimeSection />
        <NetworkSection />
        <StorageSection />
      </Flex>
      <FormActions
        dirty={changed.length > 0}
        count={changed.length}
        restart
        onReset={reset}
        onSave={handleSave}
      />
    </Form>
  )
}

function RegistrySection({ onAddMirror }: { onAddMirror: (url: string) => void }) {
  return (
    <FormSection
      title={$gettext('Registry Configuration')}
      extra={
        <Dropdown
          trigger={['click']}
          menu={{
            items: [
              { key: 'https://docker.1ms.run', label: $gettext('China - Millisecond') },
              { key: 'https://docker.m.daocloud.io', label: $gettext('China - DaoCloud') },
              {
                key: 'https://mirror.ccs.tencentyun.com',
                label: $gettext('China - Tencent (Internal only)'),
              },
            ],
            onClick: ({ key }) => onAddMirror(key),
          }}
        >
          <Button icon={<DownOutlined />} iconPlacement="end">
            {$gettext('Presets')}
          </Button>
        </Dropdown>
      }
    >
      <Form.Item
        name="registry-mirrors"
        label={$gettext('Registry Mirrors')}
        className="col-span-full"
        extra={$gettext(
          'Configure registry mirrors to speed up image downloads. Domestic users can configure domestic mirrors.',
        )}
      >
        <DynamicTags
          placeholder={$gettext('Enter mirror address, e.g., https://registry.example.com')}
        />
      </Form.Item>
      <Form.Item
        name="insecure-registries"
        label={$gettext('Insecure Registries')}
        className="col-span-full"
        extra={$gettext(
          'Insecure registries allow Docker to communicate with registries using HTTP or self-signed certificates. Use with caution.',
        )}
      >
        <DynamicTags placeholder={$gettext('e.g., 192.168.1.100:5000')} />
      </Form.Item>
    </FormSection>
  )
}

function LogSection() {
  return (
    <FormSection
      title={$gettext('Log Configuration')}
      description={$gettext(
        'Configure log driver and rotation settings. Setting max-size and max-file can prevent log files from growing indefinitely.',
      )}
    >
      <Form.Item name="log-driver" label={$gettext('Log Driver')}>
        <Select
          placeholder={$gettext('Select log driver')}
          options={toOptions([
            'json-file',
            'local',
            'journald',
            'syslog',
            'fluentd',
            'gelf',
            'splunk',
            'awslogs',
            'none',
          ])}
        />
      </Form.Item>
      <Form.Item name={['log-opts', 'max-size']} label={$gettext('Max Size')}>
        <Input placeholder={$gettext('e.g., 10m, 100m, 1g')} />
      </Form.Item>
      <Form.Item name={['log-opts', 'max-file']} label={$gettext('Max Files')}>
        <Input placeholder={$gettext('e.g., 3, 5, 10')} />
      </Form.Item>
    </FormSection>
  )
}

function RuntimeSection() {
  return (
    <FormSection title={$gettext('Runtime Options')}>
      <Form.Item
        name="live-restore"
        label={$gettext('Live Restore')}
        extra={$gettext('Keep containers alive during daemon downtime')}
      >
        <Switch />
      </Form.Item>
      <Form.Item name="cgroup-driver" label={$gettext('Cgroup Driver')}>
        <Select
          placeholder={$gettext('Select cgroup driver')}
          options={[
            { label: $gettext('Default'), value: '' },
            ...toOptions(['systemd', 'cgroupfs']),
          ]}
        />
      </Form.Item>
    </FormSection>
  )
}

function NetworkSection() {
  return (
    <FormSection title={$gettext('Network Configuration')}>
      <Form.Item
        name="ipv6"
        label={$gettext('IPv6')}
        extra={
          <>
            {$gettext('Requires additional configuration.')}{' '}
            <a href="https://docs.docker.com/engine/daemon/ipv6/" target="_blank" rel="noreferrer">
              {$gettext('Docs')}
            </a>
          </>
        }
      >
        <Switch />
      </Form.Item>
      <Form.Item name="ip-forward" label={$gettext('IP Forward')}>
        <Switch />
      </Form.Item>
      <Form.Item
        name="bip"
        label={$gettext('Bridge IP')}
        extra={$gettext('Default bridge network IP range, e.g., 172.17.0.1/16')}
      >
        <Input />
      </Form.Item>
      <Form.Item name="dns" label={$gettext('DNS Servers')}>
        <DynamicTags placeholder={$gettext('e.g., 8.8.8.8, 114.114.114.114')} />
      </Form.Item>
      <Form.Item
        name="firewall-backend"
        label={$gettext('Firewall Backend')}
        extra={$gettext(
          'Configure Docker firewall backend. nftables is experimental and does not support Swarm mode.',
        )}
      >
        <Select
          placeholder={$gettext('Select firewall backend')}
          options={[
            { label: `iptables (${$gettext('Default')})`, value: '' },
            { label: 'iptables', value: 'iptables' },
            { label: `nftables (${$gettext('Experimental')})`, value: 'nftables' },
          ]}
        />
      </Form.Item>
    </FormSection>
  )
}

function StorageSection() {
  return (
    <FormSection title={$gettext('Storage & Paths')}>
      <Form.Item name="storage-driver" label={$gettext('Storage Driver')}>
        <Select
          placeholder={$gettext('Select storage driver')}
          options={[
            { label: $gettext('Default'), value: '' },
            ...toOptions(['overlay2', 'fuse-overlayfs', 'btrfs', 'zfs', 'vfs']),
          ]}
        />
      </Form.Item>
      <Form.Item
        name="data-root"
        label={$gettext('Data Root')}
        extra={$gettext('Docker data directory, default is /var/lib/docker')}
      >
        <PathPicker dir />
      </Form.Item>
      <Form.Item name="hosts" label={$gettext('Socket/Hosts')}>
        <DynamicTags
          placeholder={$gettext('e.g., unix:///var/run/docker.sock, tcp://0.0.0.0:2375')}
        />
      </Form.Item>
    </FormSection>
  )
}
