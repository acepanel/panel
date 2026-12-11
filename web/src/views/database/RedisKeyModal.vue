<script setup lang="ts">
import { NInput, NInputNumber, NSelect } from 'naive-ui'
import { useGettext } from 'vue3-gettext'

import database from '@/api/panel/database'

const { $gettext } = useGettext()
const show = defineModel<boolean>('show', { type: Boolean, required: true })

const props = defineProps<{
  serverId: number
  db: number
  keyName?: string
  mode: 'view' | 'create'
}>()

const emit = defineEmits<{
  (e: 'saved'): void
}>()

const loading = ref(false)
const defaultModel = () => ({
  key: '',
  value: '',
  type: 'string',
  ttl: -1 as number,
})
const model = ref(defaultModel())
// 值太长时后端不取回，表单只读，免得拿空值覆盖原值
const truncated = ref(false)

const typeOptions = [
  { label: 'String', value: 'string' },
  { label: 'List', value: 'list' },
  { label: 'Set', value: 'set' },
  { label: 'ZSet', value: 'zset' },
  { label: 'Hash', value: 'hash' },
]

const valuePlaceholder = computed(() => {
  if (truncated.value) {
    return $gettext('The value is too long to display and cannot be modified here')
  }
  return model.value.type === 'string' ? $gettext('Enter value') : $gettext('Enter JSON value')
})

// 每次打开加一，丢弃之前打开时还没返回的读取结果
let seq = 0

// 弹窗打开时先重置，查看模式再读取 key
watch(show, async (val) => {
  if (!val) return
  const current = ++seq
  model.value = defaultModel()
  truncated.value = false
  loading.value = false
  if (props.mode !== 'view' || !props.keyName) return
  loading.value = true
  try {
    const data: any = await database.redisKeyGet(props.serverId, props.db, props.keyName)
    if (current !== seq) return
    model.value = {
      key: data.key,
      value: data.value,
      type: data.type,
      ttl: data.ttl,
    }
    truncated.value = data.truncated
  } catch {
    // 读不出来时不能留着空表单让人提交，错误已由全局提示
    if (current === seq) show.value = false
  } finally {
    if (current === seq) loading.value = false
  }
})

const handleSave = async () => {
  await database.redisKeySet({
    server_id: props.serverId,
    db: props.db,
    key: model.value.key,
    value: model.value.value,
    type: model.value.type,
    ttl: model.value.ttl > 0 ? model.value.ttl : 0,
  })
  show.value = false
  window.$message.success($gettext('Saved successfully'))
  emit('saved')
}
</script>

<template>
  <app-modal
    v-model:show="show"
    :title="mode === 'create' ? $gettext('Create Key') : $gettext('View Key')"
  >
    <n-spin :show="loading">
      <n-form :model="model" :disabled="truncated">
        <n-form-item :label="$gettext('Type')">
          <n-select v-model:value="model.type" :options="typeOptions" :disabled="mode === 'view'" />
        </n-form-item>
        <n-form-item :label="$gettext('Key')">
          <n-input
            v-model:value="model.key"
            :disabled="mode === 'view'"
            :placeholder="$gettext('Enter key name')"
          />
        </n-form-item>
        <n-form-item :label="$gettext('Value')">
          <n-input
            v-model:value="model.value"
            type="textarea"
            :rows="10"
            :placeholder="valuePlaceholder"
          />
        </n-form-item>
        <n-form-item label="TTL">
          <n-input-number
            v-model:value="model.ttl"
            w-full
            :min="-1"
            :placeholder="$gettext('-1 means no expiration')"
          />
        </n-form-item>
      </n-form>
    </n-spin>
    <app-button type="info" block :disabled="loading || truncated" @click="handleSave">
      {{ $gettext('Submit') }}
    </app-button>
  </app-modal>
</template>
