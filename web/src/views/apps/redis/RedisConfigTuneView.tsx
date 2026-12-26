import type redis from '@/api/apps/redis'
import ConfigTuneForm from '@/components/common/ConfigTuneForm'
import { $gettext } from '@/utils/gettext'
import { toOptions } from '@/utils/options'
import { composeSize, type TuneGroup, type TunePreset } from '@/utils/tune'
import { mbToPair, redisPreset } from '@/utils/tunepreset'

interface RedisConfigTuneViewProps {
  api: typeof redis
  service: string
  defaultGroup?: string
}

export default function RedisConfigTuneView({
  api,
  service,
  defaultGroup,
}: RedisConfigTuneViewProps) {
  const groups: TuneGroup[] = [
    {
      name: 'general',
      tab: $gettext('General'),
      fields: [
        {
          key: 'bind',
          label: $gettext('Bind (bind)'),
          type: 'text',
          placeholder: $gettext('e.g. 127.0.0.1'),
        },
        {
          key: 'port',
          label: $gettext('Port (port)'),
          type: 'number',
          placeholder: $gettext('e.g. 6379'),
          min: 1,
          max: 65535,
        },
        {
          key: 'databases',
          label: $gettext('Databases (databases)'),
          type: 'number',
          placeholder: $gettext('e.g. 16'),
          min: 1,
        },
        {
          key: 'requirepass',
          label: $gettext('Password (requirepass)'),
          type: 'text',
          placeholder: $gettext('Leave empty for no password'),
          password: true,
        },
        {
          key: 'timeout',
          label: $gettext('Timeout (timeout)'),
          type: 'number',
          placeholder: $gettext('e.g. 0 (disabled) or seconds'),
          min: 0,
        },
        {
          key: 'tcp_keepalive',
          label: $gettext('TCP Keepalive (tcp-keepalive)'),
          type: 'number',
          placeholder: $gettext('e.g. 300'),
          min: 0,
        },
      ],
    },
    {
      name: 'memory',
      tab: $gettext('Memory'),
      fields: [
        {
          key: 'maxmemory',
          label: $gettext('Max Memory (maxmemory)'),
          type: 'size',
          placeholder: $gettext('e.g. 256'),
          min: 0,
          units: ['kb', 'mb', 'gb'],
          defaultUnit: 'mb',
        },
        {
          key: 'maxmemory_policy',
          label: $gettext('Maxmemory Policy (maxmemory-policy)'),
          type: 'select',
          options: toOptions([
            'noeviction',
            'allkeys-lru',
            'allkeys-lfu',
            'allkeys-random',
            'volatile-lru',
            'volatile-lfu',
            'volatile-random',
            'volatile-ttl',
          ]),
        },
      ],
    },
    {
      name: 'persistence',
      tab: $gettext('Persistence'),
      fields: [
        {
          key: 'appendonly',
          label: $gettext('Append Only (appendonly)'),
          type: 'select',
          options: toOptions(['yes', 'no']),
        },
        {
          key: 'appendfsync',
          label: $gettext('Append Fsync (appendfsync)'),
          type: 'select',
          options: toOptions(['always', 'everysec', 'no']),
        },
      ],
    },
  ]

  const preset: TunePreset = {
    fields: ['memory'],
    scenarioOptions: [
      { label: $gettext('Cache only'), value: 'cache' },
      { label: $gettext('Cache and storage mixed'), value: 'mixed' },
      { label: $gettext('Persistent storage'), value: 'persistent' },
    ],
    memoryRatio: 0.5,
    apply: (profile) => {
      const values = redisPreset(profile)
      const maxmemory = mbToPair(values.maxmemoryMB, ['mb', 'gb'])
      return {
        maxmemory: composeSize(maxmemory.num, maxmemory.unit),
        maxmemory_policy: values.maxmemoryPolicy,
        appendonly: values.appendonly,
        appendfsync: values.appendfsync,
      }
    },
  }

  return (
    <ConfigTuneForm
      queryKey={[service, 'configTune']}
      fetch={api.configTune}
      save={api.saveConfigTune}
      groups={groups}
      defaultGroup={defaultGroup}
      preset={preset}
      restart
    />
  )
}
