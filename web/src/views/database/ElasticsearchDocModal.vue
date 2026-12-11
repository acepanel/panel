<script setup lang="ts">
import { useGettext } from 'vue3-gettext'

import database from '@/api/panel/database'

const { $gettext } = useGettext()
const show = defineModel<boolean>('show', { type: Boolean, required: true })

const props = defineProps<{
  serverId: number
  index: string
  docId?: string
  mode: 'view' | 'create'
}>()

const emit = defineEmits<{
  (e: 'saved'): void
}>()

const loading = ref(false)
const model = ref({
  id: '',
  body: '',
})

// 每次打开加一，丢弃之前打开时还没返回的读取结果
let seq = 0

// 映射关闭了 _source 的文档原文是空串，解析不了就原样显示
const formatSource = (source: string) => {
  try {
    return JSON.stringify(JSON.parse(source), null, 2)
  } catch {
    return source
  }
}

// 弹窗打开时先重置，查看模式再读取文档
watch(show, async (val) => {
  if (!val) return
  const current = ++seq
  loading.value = false
  if (props.mode === 'create') {
    model.value = { id: '', body: '{\n  \n}' }
    return
  }
  model.value = { id: '', body: '' }
  if (!props.docId) return
  loading.value = true
  try {
    const data: any = await database.esDocumentGet(props.serverId, props.index, props.docId)
    if (current !== seq) return
    model.value = { id: data.id, body: formatSource(data.source) }
  } catch {
    // 读不出来时不能留着空表单让人提交，错误已由全局提示
    if (current === seq) show.value = false
  } finally {
    if (current === seq) loading.value = false
  }
})

const handleSave = async () => {
  await database.esDocumentSet({
    server_id: props.serverId,
    index: props.index,
    id: model.value.id || undefined,
    body: model.value.body,
  })
  show.value = false
  window.$message.success($gettext('Saved successfully'))
  emit('saved')
}
</script>

<template>
  <app-modal
    v-model:show="show"
    :title="mode === 'create' ? $gettext('Create Document') : $gettext('View Document')"
  >
    <n-spin :show="loading">
      <n-form :model="model">
        <n-form-item label="ID">
          <n-input
            v-model:value="model.id"
            :disabled="mode === 'view'"
            :placeholder="$gettext('Leave empty for auto-generated ID')"
          />
        </n-form-item>
        <n-form-item :label="$gettext('Document (JSON)')">
          <n-input
            v-model:value="model.body"
            type="textarea"
            :rows="15"
            :placeholder="$gettext('Enter JSON document')"
          />
        </n-form-item>
      </n-form>
    </n-spin>
    <app-button type="info" block :disabled="loading" @click="handleSave">
      {{ $gettext('Submit') }}
    </app-button>
  </app-modal>
</template>
