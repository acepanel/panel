<script setup lang="ts">
import { useGettext } from 'vue3-gettext'

import type { CronType } from './cron'
import { classifyCron } from './cron'

const { $gettext } = useGettext()

const value = defineModel<string>('value', {
  type: String,
  required: true,
})

const props = defineProps<{
  exclude?: CronType[]
}>()

const selectedOption = ref<CronType>('every-n-minutes')

const formData = ref({
  nSeconds: 5,
  nMinutes: 30,
  nHours: 2,
  nDays: 3,

  minute: 30,
  hour: 1,
  day: 3,
  month: 1, // 1-12
  weekday: 1, // 0-6，0 为周日

  customCron: '* * * * *',
})

const initialized = ref(false)

const STEP_FIELDS: Partial<Record<CronType, 'nSeconds' | 'nMinutes' | 'nHours' | 'nDays'>> = {
  'every-n-seconds': 'nSeconds',
  'every-n-minutes': 'nMinutes',
  'every-n-hours': 'nHours',
  'every-n-days': 'nDays',
}

const parseCron = (cron: string) => {
  const { type, n, ...time } = classifyCron(cron)
  selectedOption.value = type
  Object.assign(formData.value, time)
  if (type === 'custom') formData.value.customCron = cron
  const stepField = STEP_FIELDS[type]
  if (stepField && n) formData.value[stepField] = n
}

const options = (
  [
    { label: $gettext('Every Second'), value: 'every-second' },
    { label: $gettext('Every N Seconds'), value: 'every-n-seconds' },
    { label: $gettext('Every Minute'), value: 'every-minute' },
    { label: $gettext('Every N Minutes'), value: 'every-n-minutes' },
    { label: $gettext('Every N Hours'), value: 'every-n-hours' },
    { label: $gettext('Every N Days'), value: 'every-n-days' },
    { label: $gettext('Hourly'), value: 'every-hour' },
    { label: $gettext('Daily'), value: 'every-day' },
    { label: $gettext('Weekly'), value: 'every-week' },
    { label: $gettext('Monthly'), value: 'every-month' },
    { label: $gettext('Yearly'), value: 'every-year' },
    { label: $gettext('After Reboot'), value: 'reboot' },
    { label: $gettext('Custom'), value: 'custom' },
  ] as { label: string; value: CronType }[]
).filter((option) => !props.exclude?.includes(option.value))

const weekdayOptions = [
  { label: $gettext('Sunday'), value: 0 },
  { label: $gettext('Monday'), value: 1 },
  { label: $gettext('Tuesday'), value: 2 },
  { label: $gettext('Wednesday'), value: 3 },
  { label: $gettext('Thursday'), value: 4 },
  { label: $gettext('Friday'), value: 5 },
  { label: $gettext('Saturday'), value: 6 },
]

const monthOptions = Array.from({ length: 12 }, (_, i) => ({
  label: $gettext('Month %{month}', { month: String(i + 1) }),
  value: i + 1,
}))

const generateCron = (): string => {
  const { minute, hour, day, month, weekday, nMinutes, nHours, nDays, customCron } = formData.value

  switch (selectedOption.value) {
    case 'every-second':
      // 秒级为 6 字段，首位是秒
      return '* * * * * *'

    case 'every-n-seconds':
      return `*/${formData.value.nSeconds} * * * * *`

    case 'every-minute':
      return '* * * * *'

    case 'every-n-minutes':
      return `*/${nMinutes} * * * *`

    case 'every-n-hours':
      return `${minute} */${nHours} * * *`

    case 'every-n-days':
      return `${minute} ${hour} */${nDays} * *`

    case 'every-hour':
      return `${minute} * * * *`

    case 'every-day':
      return `${minute} ${hour} * * *`

    case 'every-week':
      return `${minute} ${hour} * * ${weekday}`

    case 'every-month':
      return `${minute} ${hour} ${day} * *`

    case 'every-year':
      return `${minute} ${hour} ${day} ${month} *`

    case 'custom':
      return customCron

    case 'reboot':
      return '@reboot'

    default:
      return '* * * * *'
  }
}

onMounted(() => {
  if (value.value) {
    parseCron(value.value)
  }
  nextTick(() => {
    initialized.value = true
  })
})

// 挂载解析时不回写，保留传入的原表达式
watch(
  [selectedOption, formData],
  () => {
    if (initialized.value) {
      value.value = generateCron()
    }
  },
  { deep: true },
)

const showMonth = computed(() => selectedOption.value === 'every-year')

const showDay = computed(() =>
  ['every-n-days', 'every-month', 'every-year'].includes(selectedOption.value),
)

const showWeekday = computed(() => selectedOption.value === 'every-week')

const showHour = computed(() =>
  ['every-n-days', 'every-day', 'every-week', 'every-month', 'every-year'].includes(
    selectedOption.value,
  ),
)

const showMinute = computed(() =>
  [
    'every-n-minutes',
    'every-n-hours',
    'every-n-days',
    'every-hour',
    'every-day',
    'every-week',
    'every-month',
    'every-year',
  ].includes(selectedOption.value),
)

const showNDays = computed(() => selectedOption.value === 'every-n-days')
const showNHours = computed(() => selectedOption.value === 'every-n-hours')
const showNMinutes = computed(() => selectedOption.value === 'every-n-minutes')
const showNSeconds = computed(() => selectedOption.value === 'every-n-seconds')
const showCustom = computed(() => selectedOption.value === 'custom')
</script>

<template>
  <n-flex vertical :size="12">
    <n-flex align="center" :wrap="true">
      <n-select v-model:value="selectedOption" :options="options" class="shrink-0 md:!w-40" />

      <n-input-number
        v-if="showNSeconds"
        v-model:value="formData.nSeconds"
        :min="1"
        :max="59"
        :style="{ width: '140px' }"
      >
        <template #suffix>{{ $gettext('Seconds') }}</template>
      </n-input-number>

      <n-input-number
        v-if="showNMinutes"
        v-model:value="formData.nMinutes"
        :min="1"
        :max="59"
        :style="{ width: '140px' }"
      >
        <template #suffix>{{ $gettext('Minutes') }}</template>
      </n-input-number>

      <n-input-number
        v-if="showNHours"
        v-model:value="formData.nHours"
        :min="1"
        :max="23"
        :style="{ width: '140px' }"
      >
        <template #suffix>{{ $gettext('Hours') }}</template>
      </n-input-number>

      <n-input-number
        v-if="showNDays"
        v-model:value="formData.nDays"
        :min="1"
        :max="31"
        :style="{ width: '140px' }"
      >
        <template #suffix>{{ $gettext('Days') }}</template>
      </n-input-number>

      <n-select
        v-if="showMonth"
        v-model:value="formData.month"
        :options="monthOptions"
        :style="{ width: '140px' }"
      />

      <n-input-number
        v-if="showDay && !showNDays"
        v-model:value="formData.day"
        :min="1"
        :max="31"
        :style="{ width: '140px' }"
      >
        <template #suffix>{{ $gettext('Day') }}</template>
      </n-input-number>

      <n-select
        v-if="showWeekday"
        v-model:value="formData.weekday"
        :options="weekdayOptions"
        :style="{ width: '140px' }"
      />

      <n-input-number
        v-if="showHour"
        v-model:value="formData.hour"
        :min="0"
        :max="23"
        :style="{ width: '140px' }"
      >
        <template #suffix>{{ $gettext('Hour') }}</template>
      </n-input-number>

      <n-input-number
        v-if="showMinute && !showNMinutes"
        v-model:value="formData.minute"
        :min="0"
        :max="59"
        :style="{ width: '140px' }"
      >
        <template #suffix>{{ $gettext('Minute') }}</template>
      </n-input-number>

      <n-input
        v-if="showCustom"
        v-model:value="formData.customCron"
        :placeholder="$gettext('Enter Cron expression')"
        class="md:!w-60"
      />
    </n-flex>

    <n-text depth="3">
      <cron-preview :cron="value" />
    </n-text>
  </n-flex>
</template>

<style scoped lang="scss"></style>
