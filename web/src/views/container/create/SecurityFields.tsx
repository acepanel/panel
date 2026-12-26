import { Form, Input, Select, Switch } from 'antd'

import DynamicInput from '@/components/common/DynamicInput'
import PairInput from '@/components/common/PairInput'
import FormGrid from '@/components/system/FormGrid'
import { $gettext } from '@/utils/gettext'
import { toOptions } from '@/utils/options'

import type { Device } from './model'
import { pairKeys, required } from './rules'

const capabilities = toOptions([
  'ALL',
  'AUDIT_CONTROL',
  'AUDIT_READ',
  'AUDIT_WRITE',
  'BLOCK_SUSPEND',
  'BPF',
  'CHECKPOINT_RESTORE',
  'CHOWN',
  'DAC_OVERRIDE',
  'DAC_READ_SEARCH',
  'FOWNER',
  'FSETID',
  'IPC_LOCK',
  'IPC_OWNER',
  'KILL',
  'LEASE',
  'LINUX_IMMUTABLE',
  'MAC_ADMIN',
  'MAC_OVERRIDE',
  'MKNOD',
  'NET_ADMIN',
  'NET_BIND_SERVICE',
  'NET_BROADCAST',
  'NET_RAW',
  'PERFMON',
  'SETFCAP',
  'SETGID',
  'SETPCAP',
  'SETUID',
  'SYS_ADMIN',
  'SYS_BOOT',
  'SYS_CHROOT',
  'SYS_MODULE',
  'SYS_NICE',
  'SYS_PACCT',
  'SYS_PTRACE',
  'SYS_RAWIO',
  'SYS_RESOURCE',
  'SYS_TIME',
  'SYS_TTY_CONFIG',
  'SYSLOG',
  'WAKE_ALARM',
])

export default function SecurityFields() {
  return (
    <>
      <div className="grid grid-cols-2 gap-x-6">
        <Form.Item name="privileged" label={$gettext('Privileged')}>
          <Switch />
        </Form.Item>
        <Form.Item name="readonly_rootfs" label={$gettext('Read-Only')}>
          <Switch />
        </Form.Item>
      </div>
      <FormGrid columns={2}>
        <Form.Item name="cap_add" label={$gettext('Add Capabilities')}>
          <Select mode="multiple" allowClear options={capabilities} />
        </Form.Item>
        <Form.Item name="cap_drop" label={$gettext('Drop Capabilities')}>
          <Select mode="multiple" allowClear options={capabilities} />
        </Form.Item>
      </FormGrid>
      <Form.Item name="security_opt" label={$gettext('Security Options')}>
        <DynamicInput placeholder={$gettext('e.g., no-new-privileges')} />
      </Form.Item>
      <Form.Item name="devices" label={$gettext('Devices')}>
        <DynamicInput<Device> onCreate={() => ({ host: '', container: '', permissions: 'rwm' })}>
          {(_, __, index) => (
            <div className="flex items-start gap-2 max-md:flex-col max-md:items-stretch max-md:pb-2">
              <Form.Item
                name={['devices', index, 'host']}
                className="mb-0 min-w-0 flex-1"
                rules={[required()]}
              >
                <Input placeholder={$gettext('Host path')} />
              </Form.Item>
              <Form.Item name={['devices', index, 'container']} className="mb-0 min-w-0 flex-1">
                <Input placeholder={$gettext('Container path, same as host if empty')} />
              </Form.Item>
              <Form.Item name={['devices', index, 'permissions']} className="mb-0 md:w-24">
                <Select options={toOptions(['rwm', 'rw', 'r'])} />
              </Form.Item>
            </div>
          )}
        </DynamicInput>
      </Form.Item>
      <Form.Item
        name="sysctls"
        label={$gettext('Kernel Parameters')}
        rules={[pairKeys($gettext('Name'))]}
      >
        <PairInput
          keyPlaceholder={$gettext('e.g., net.core.somaxconn')}
          valuePlaceholder={$gettext('Value')}
        />
      </Form.Item>
    </>
  )
}
