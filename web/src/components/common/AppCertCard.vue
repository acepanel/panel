<script setup lang="ts">
import type { Method } from 'alova'
import { useGettext } from 'vue3-gettext'

const props = defineProps<{
  fetch: () => Method
  save: (data: { mode: string; cert: string; key: string }) => Method
}>()

const emit = defineEmits<{
  saved: []
}>()

const { $gettext } = useGettext()

const modeOptions = [
  { label: $gettext('Follow Panel Certificate'), value: 'panel' },
  { label: $gettext('Custom Certificate'), value: 'custom' },
]

const { data: model } = useRequest(props.fetch, {
  initialData: { mode: 'panel', cert: '', key: '' },
})

const handleSave = async () => {
  await props.save(model.value)
  window.$message.success($gettext('Saved successfully'))
  emit('saved')
}
</script>

<template>
  <n-card :title="$gettext('Access Certificate')">
    <n-flex vertical>
      <n-alert type="info">
        {{
          $gettext(
            'The certificate used to access this app over HTTPS. When following the panel certificate it is kept in sync automatically, and the app stays on HTTP while HTTPS is disabled for the panel.',
          )
        }}
      </n-alert>
      <n-radio-group v-model:value="model.mode">
        <n-radio-button
          v-for="option in modeOptions"
          :key="option.value"
          :value="option.value"
          :label="option.label"
        />
      </n-radio-group>
      <template v-if="model.mode === 'custom'">
        <n-input
          v-model:value="model.cert"
          type="textarea"
          :placeholder="$gettext('Certificate')"
          :autosize="{ minRows: 8, maxRows: 12 }"
        />
        <n-input
          v-model:value="model.key"
          type="textarea"
          :placeholder="$gettext('Private Key')"
          :autosize="{ minRows: 8, maxRows: 12 }"
        />
      </template>
      <n-flex>
        <app-button type="primary" @click="handleSave">
          {{ $gettext('Save') }}
        </app-button>
      </n-flex>
    </n-flex>
  </n-card>
</template>
