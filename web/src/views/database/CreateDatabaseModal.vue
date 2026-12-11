<script setup lang="ts">
import { NButton, NInput } from 'naive-ui'
import { useGettext } from 'vue3-gettext'

import database from '@/api/panel/database'
import { generateRandomString } from '@/utils'
import { databaseFeatures } from '@/utils/database'

const props = defineProps<{
  type: string
  servers: any[]
}>()

const { $gettext } = useGettext()
const show = defineModel<boolean>('show', { type: Boolean, required: true })
const defaultModel = () => ({
  server_id: null,
  name: '',
  create_user: false,
  username: '',
  password: '',
  host: 'localhost',
})
const createModel = ref(defaultModel())
const features = computed(() => databaseFeatures(props.type))

const serverOptions = computed(() =>
  props.servers
    .filter((server) => server.type === props.type)
    .map((server) => ({ label: server.name, value: server.id })),
)

const hostTypeOptions = [
  { label: $gettext('Local (localhost)'), value: 'localhost' },
  { label: $gettext('All (%)'), value: '%' },
  { label: $gettext('Specific'), value: 'specific' },
]
const hostType = ref('localhost')

// 监听 hostType 变化，同步到 createModel.host
watch(hostType, (val) => {
  if (val !== 'specific') {
    createModel.value.host = val
  } else {
    createModel.value.host = ''
  }
})

const handleCreate = async () => {
  try {
    // host 只对账号身份带 host 的类型有意义
    await database.create({
      ...createModel.value,
      host: features.value.host ? createModel.value.host : '',
    })
  } finally {
    // 失败时用户或库可能已经建出来了，列表照样刷新
    window.$bus.emit('database:refresh')
  }
  show.value = false
  window.$message.success($gettext('Created successfully'))
}

watch(
  () => show.value,
  (value) => {
    if (value) {
      // 弹窗复用同一实例，重新打开时重置表单，避免残留上一种数据库类型选中的服务器
      createModel.value = defaultModel()
      hostType.value = 'localhost'
    }
  },
)
</script>

<template>
  <app-modal v-model:show="show" :title="$gettext('Create Database')">
    <n-form :model="createModel">
      <n-form-item path="server_id" :label="$gettext('Server')">
        <n-select
          v-model:value="createModel.server_id"
          @keydown.enter.prevent
          :placeholder="$gettext('Select server')"
          :options="serverOptions"
        />
      </n-form-item>
      <n-form-item path="database" :label="$gettext('Database Name')">
        <n-input
          v-model:value="createModel.name"
          type="text"
          @keydown.enter.prevent
          :placeholder="$gettext('Enter database name')"
        />
      </n-form-item>
      <n-form-item path="create_user" :label="$gettext('Create User')">
        <n-switch v-model:value="createModel.create_user" />
      </n-form-item>
      <n-form-item
        v-if="!createModel.create_user"
        path="username"
        :label="features.access === 'owner' ? $gettext('Owner') : $gettext('Authorized User')"
      >
        <n-input
          v-model:value="createModel.username"
          type="text"
          @keydown.enter.prevent
          :placeholder="
            features.access === 'owner'
              ? $gettext('Enter owner username (leave empty to keep it with the server account)')
              : $gettext('Enter authorized username (leave empty for no authorization)')
          "
        />
      </n-form-item>
      <n-form-item v-if="createModel.create_user" path="username" :label="$gettext('Username')">
        <n-input
          v-model:value="createModel.username"
          type="text"
          @keydown.enter.prevent
          :placeholder="$gettext('Enter username')"
        />
      </n-form-item>
      <n-form-item v-if="createModel.create_user" path="password" :label="$gettext('Password')">
        <n-input-group>
          <n-input
            v-model:value="createModel.password"
            type="password"
            show-password-on="click"
            @keydown.enter.prevent
            :placeholder="$gettext('Enter password')"
          />
          <n-button @click="createModel.password = generateRandomString(16)">
            {{ $gettext('Generate') }}
          </n-button>
        </n-input-group>
      </n-form-item>
      <n-form-item
        v-if="createModel.create_user && features.host"
        path="host-select"
        :label="$gettext('Host')"
      >
        <n-select
          v-model:value="hostType"
          @keydown.enter.prevent
          :placeholder="$gettext('Select host')"
          :options="hostTypeOptions"
        />
      </n-form-item>
      <n-form-item
        v-if="createModel.create_user && hostType === 'specific' && features.host"
        path="host"
        :label="$gettext('Specific Host')"
      >
        <n-input
          v-model:value="createModel.host"
          type="text"
          @keydown.enter.prevent
          :placeholder="$gettext('Enter supported host address')"
        />
      </n-form-item>
    </n-form>
    <app-button type="info" block @click="handleCreate">
      {{ $gettext('Submit') }}
    </app-button>
  </app-modal>
</template>

<style scoped lang="scss"></style>
