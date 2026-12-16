<script setup lang="ts">
import { useGettext } from 'vue3-gettext'

import home from '@/api/panel/home'
import website from '@/api/panel/website'
import { notifyWebsiteCreated } from '@/utils'

const show = defineModel<boolean>('show', { type: Boolean, required: true })
const type = defineModel<string>('type', { type: String, required: true })

const { $gettext } = useGettext()

const bulkCreate = ref('')

// 每次打开清空上次内容，避免重复创建
watch(show, (value) => {
  if (value) {
    bulkCreate.value = ''
  }
})

const selectedType = ref('proxy')

const effectiveType = computed(() => {
  if (type.value === 'all') {
    return selectedType.value
  }
  return type.value
})

const { data: installedEnvironment } = useRequest(home.installedEnvironment, {
  initialData: {
    php: [],
    db: [
      {
        label: '',
        value: '',
      },
    ],
  },
})

interface BulkCreateModel {
  type: string
  name: string
  listens: Array<string>
  domains: Array<string>
  path: string
  proxy: string
  php: number
  remark: string
}

const typeOptions = computed(() => [
  { label: $gettext('Reverse Proxy'), value: 'proxy' },
  { label: $gettext('PHP'), value: 'php' },
  { label: $gettext('Pure Static'), value: 'static' },
])

const modalTitle = computed(() => {
  switch (effectiveType.value) {
    case 'proxy':
      return $gettext('Bulk Create Reverse Proxy Website')
    case 'php':
      return $gettext('Bulk Create PHP Website')
    case 'static':
      return $gettext('Bulk Create Pure Static Website')
    default:
      return $gettext('Bulk Create Website')
  }
})

const placeholderText = computed(() => {
  if (effectiveType.value === 'proxy') {
    return $gettext('name|domain|port|proxy_target|remark')
  }
  if (effectiveType.value === 'php') {
    return $gettext('name|domain|port|path|php_version|remark')
  }
  return $gettext('name|domain|port|path|remark')
})

const fourthColumnHelp = computed(() => {
  if (effectiveType.value === 'proxy') {
    return $gettext(
      'Proxy Target: The target address for reverse proxy (e.g., http://127.0.0.1:3000).',
    )
  }
  return $gettext('Path: The path of the website, can be empty to use the default path.')
})

const phpVersionHelp = computed(() => {
  const items = (installedEnvironment.value?.php ?? [])
    .map((item: { label: string; value: number }) => `${item.label}=${item.value}`)
    .join(', ')
  return $gettext('PHP Version: %{ items }', { items })
})

const handleCreate = async () => {
  const lines = bulkCreate.value.split('\n')
  const filteredLines = lines.filter((line) => line.trim() !== '')
  if (filteredLines.length === 0) return
  const minParts = effectiveType.value === 'php' ? 5 : 4
  const requests: Promise<unknown>[] = []
  for (const line of filteredLines) {
    const parts = line.split('|')
    if (parts.length < minParts) {
      window.$message.error($gettext('The format is incorrect, please check'))
      return
    }
    const name = (parts[0] ?? '').trim()
    const domains = (parts[1] ?? '')
      .trim()
      .split(',')
      .map((item) => item.trim())
    const listens = (parts[2] ?? '')
      .trim()
      .split(',')
      .map((item) => item.trim())
    const fourthColumn = (parts[3] ?? '').trim()
    const isPHP = effectiveType.value === 'php'
    const php = isPHP ? Number((parts[4] ?? '').trim()) || 0 : 0
    const remark = (parts[isPHP ? 5 : 4] ?? '').trim()

    const model: BulkCreateModel = {
      type: effectiveType.value,
      name: name,
      listens: listens,
      domains: domains,
      path: effectiveType.value === 'proxy' ? '' : fourthColumn,
      proxy: effectiveType.value === 'proxy' ? fourthColumn : '',
      php: php,
      remark: remark,
    }

    model.domains = model.domains.filter((item) => item !== '')
    model.listens = model.listens.filter((item) => item !== '')
    if (model.listens.length === 0) {
      model.listens.push('80')
    }
    // 未配置证书时不能监听 443
    model.listens = model.listens.filter((item) => item !== '443')
    requests.push(
      website.create(model).then((data: any) => {
        notifyWebsiteCreated(model.name, data.warnings)
        window.$bus.emit('website:refresh')
      }),
    )
  }
  // 全部结束后才退出加载态，无论成败
  await Promise.allSettled(requests)
}
</script>

<template>
  <app-modal v-model:show="show" :title="modalTitle">
    <n-flex vertical>
      <n-form-item v-if="type === 'all'" :label="$gettext('Website Type')">
        <n-select
          v-model:value="selectedType"
          :options="typeOptions"
          :placeholder="$gettext('Select Website Type')"
        />
      </n-form-item>
      <n-alert type="info">
        {{
          $gettext(
            'Please enter the website name, domain, port, path, and remark in the text area below, one per line.',
          )
        }}
      </n-alert>
      <n-input
        type="textarea"
        :autosize="{ minRows: 10, maxRows: 15 }"
        :placeholder="placeholderText"
        v-model:value="bulkCreate"
      />
      <n-text>
        {{
          $gettext(
            'Name: The name of the website, which will be displayed in the website list, must be unique.',
          )
        }}
      </n-text>
      <n-text>
        {{
          $gettext(
            'Domain: The domain name of the website, multiple domains can be separated by commas.',
          )
        }}
      </n-text>
      <n-text>
        {{
          $gettext(
            'Port: The port number of the website, multiple ports can be separated by commas.',
          )
        }}
      </n-text>
      <n-text>
        {{ fourthColumnHelp }}
      </n-text>
      <n-text v-if="effectiveType === 'php'">
        {{ phpVersionHelp }}
      </n-text>
      <n-text>
        {{ $gettext('Remark: The remark of the website, can be empty.') }}
      </n-text>
      <app-button type="info" block @click="handleCreate">
        {{ $gettext('Create') }}
      </app-button>
    </n-flex>
  </app-modal>
</template>

<style scoped lang="scss"></style>
