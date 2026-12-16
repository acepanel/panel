<script setup lang="ts">
import type { SelectOption } from 'naive-ui'
import { useGettext } from 'vue3-gettext'

import firewall from '@/api/panel/firewall'
import type { CronType } from '@/components/common/cron'
import { useFormLayout } from '@/components/system/composables/useFormLayout'

const { $gettext } = useGettext()
const formLayout = useFormLayout(140)

const show = defineModel<boolean>('show', { type: Boolean, required: true })
const props = defineProps<{
  subscription?: any
}>()
const emit = defineEmits(['refresh'])

const isEdit = computed(() => !!props.subscription)

const types = [
  { label: $gettext('Blacklist: block the listed addresses'), value: 'block' },
  { label: $gettext('Whitelist: exempt the listed addresses from blacklists'), value: 'allow' },
]

const presets: SelectOption[] = [
  {
    label: 'FireHOL Level 1',
    value: 'https://iplists.firehol.org/files/firehol_level1.netset',
    description: $gettext('Hijacked networks and botnet servers, few false positives'),
  },
  {
    label: 'blocklist.de',
    value: 'https://lists.blocklist.de/lists/all.txt',
    description: $gettext('Addresses that attacked its reporting servers in the last 48 hours'),
  },
  {
    label: 'AbuseIPDB',
    value: 'https://iplists.firehol.org/files/abuseipdb_1d.ipset',
    description: $gettext('Addresses reported with full confidence in the last day'),
  },
  {
    label: 'NetAPI',
    value: 'https://netapi.com/api2/netapi-compromised-ips.txt',
    description: $gettext('Addresses that attacked its honeypots in the last 48 hours'),
  },
  {
    label: $gettext('USTC'),
    value: 'https://blackip.ustc.edu.cn/list.php?txt',
    description: $gettext(
      'Attack sources collected by the university, combined with several public lists',
    ),
  },
]

const renderPreset = (option: SelectOption) =>
  h('div', { class: 'flex items-center gap-3' }, [
    h('span', option.label as string),
    h('span', { class: 'text-xs text-gray-400 truncate' }, option.description as string),
  ])

// 秒级与开机触发不生效，每分钟拉取过频
const excludedSchedules: CronType[] = ['every-second', 'every-n-seconds', 'every-minute', 'reboot']

// 时刻随机，避免各面板同时请求列表源
const newModel = () => ({
  name: '',
  type: 'block',
  url: '',
  schedule: `${Math.floor(Math.random() * 60)} ${Math.floor(Math.random() * 24)} * * *`,
  status: true,
})

const model = ref(newModel())

watch(show, (value) => {
  if (!value) return
  const { name, type, url, schedule, status } = props.subscription ?? newModel()
  model.value = { name, type, url, schedule, status }
})

const preset = computed(() =>
  presets.some((item) => item.value === model.value.url) ? model.value.url : null,
)

const handlePreset = (url: string, option: SelectOption) => {
  model.value.name = option.label as string
  model.value.type = 'block'
  model.value.url = url
}

const handleSubmit = async () => {
  try {
    if (isEdit.value) {
      await firewall.updateSubscription(props.subscription.id, model.value)
    } else {
      await firewall.createSubscription(model.value)
    }
    window.$message.success($gettext('Saved successfully'))
    show.value = false
  } finally {
    // 应用失败时订阅可能已保存
    emit('refresh')
  }
}
</script>

<template>
  <app-modal
    v-model:show="show"
    :title="isEdit ? $gettext('Edit Subscription') : $gettext('Create Subscription')"
  >
    <n-form v-bind="formLayout">
      <n-form-item :label="$gettext('Presets')">
        <n-select
          :value="preset"
          :options="presets"
          :render-label="renderPreset"
          :placeholder="$gettext('Choose a well-known blacklist to fill in the form')"
          @update:value="handlePreset"
        />
      </n-form-item>
      <n-form-item :label="$gettext('Name')" required>
        <n-input v-model:value="model.name" :placeholder="$gettext('Subscription name')" />
      </n-form-item>
      <n-form-item :label="$gettext('Type')" required>
        <n-select v-model:value="model.type" :options="types" />
      </n-form-item>
      <n-form-item :label="$gettext('List URL')" required>
        <n-input
          v-model:value="model.url"
          :placeholder="$gettext('Plain text list with one IP, CIDR or IP range per line')"
        />
      </n-form-item>
      <n-form-item :label="$gettext('Update Schedule')" required>
        <cron-selector v-model:value="model.schedule" :exclude="excludedSchedules" />
      </n-form-item>
      <n-form-item :label="$gettext('Enabled')">
        <n-switch v-model:value="model.status" />
      </n-form-item>
    </n-form>
    <template #footer>
      <n-flex justify="end">
        <n-button @click="show = false">{{ $gettext('Cancel') }}</n-button>
        <app-button type="primary" @click="handleSubmit">
          {{ $gettext('Save') }}
        </app-button>
      </n-flex>
    </template>
  </app-modal>
</template>
