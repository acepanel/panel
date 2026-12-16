<script setup lang="ts">
import { NButton, NInput } from 'naive-ui'
import { useGettext } from 'vue3-gettext'

import database from '@/api/panel/database'
import { generateRandomString } from '@/utils'
import { databaseFeatures } from '@/utils/database'

const props = defineProps<{
  servers: any[]
}>()

const { $gettext } = useGettext()
const show = defineModel<boolean>('show', { type: Boolean, required: true })
const defaultModel = () => ({
  server_id: null,
  username: '',
  password: '',
  host: 'localhost',
  privileges: [] as string[],
  remark: '',
})
const createModel = ref(defaultModel())

const serverOptions = computed(() =>
  props.servers
    .filter((server) => databaseFeatures(server.type).access !== '')
    .map((server) => ({ label: server.name, value: server.id })),
)

const features = computed(() =>
  databaseFeatures(
    props.servers.find((server) => server.id === createModel.value.server_id)?.type ?? '',
  ),
)

const hostTypeOptions = [
  { label: $gettext('Local (localhost)'), value: 'localhost' },
  { label: $gettext('All (%)'), value: '%' },
  { label: $gettext('Specific'), value: 'specific' },
]
const hostType = ref('localhost')

watch(hostType, (val) => {
  if (val !== 'specific') {
    createModel.value.host = val
  } else {
    createModel.value.host = ''
  }
})

const handleCreate = async () => {
  // 引擎不支持的字段不提交，空输入框不算库
  const { host, privileges } = createModel.value
  try {
    await database.userCreate({
      ...createModel.value,
      host: features.value.host ? host : '',
      privileges:
        features.value.access === 'grant'
          ? privileges.map((name) => name.trim()).filter(Boolean)
          : [],
    })
  } finally {
    // 失败时账号可能已创建，仍需刷新列表
    window.$bus.emit('database-user:refresh')
  }
  show.value = false
  window.$message.success($gettext('Created successfully'))
}

watch(
  () => show.value,
  (value) => {
    if (value) {
      // 弹窗实例复用，须在打开时重置
      createModel.value = defaultModel()
      hostType.value = 'localhost'
    }
  },
)
</script>

<template>
  <app-modal v-model:show="show" :title="$gettext('Create User')">
    <n-flex vertical>
      <n-alert v-if="features.access === 'grant' || features.hint" type="info">
        <n-flex vertical :size="4">
          <span v-if="features.access === 'grant'">
            {{
              $gettext(
                'If the privilege databases does not exist, it will be created automatically.',
              )
            }}
          </span>
          <span v-if="features.hint">{{ features.hint() }}</span>
        </n-flex>
      </n-alert>
      <n-form :model="createModel">
        <n-form-item path="server_id" :label="$gettext('Server')">
          <n-select
            v-model:value="createModel.server_id"
            @keydown.enter.prevent
            :placeholder="$gettext('Select server')"
            :options="serverOptions"
          />
        </n-form-item>
        <n-form-item path="username" :label="$gettext('Username')">
          <n-input
            v-model:value="createModel.username"
            type="text"
            @keydown.enter.prevent
            :placeholder="$gettext('Enter username')"
          />
        </n-form-item>
        <n-form-item path="password" :label="$gettext('Password')">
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
        <n-form-item v-if="features.host" path="host-select" :label="$gettext('Host')">
          <n-select
            v-model:value="hostType"
            @keydown.enter.prevent
            :placeholder="$gettext('Select host')"
            :options="hostTypeOptions"
          />
        </n-form-item>
        <n-form-item
          v-if="hostType === 'specific' && features.host"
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
        <n-form-item
          v-if="features.access === 'grant'"
          path="privileges"
          :label="$gettext('Privileges')"
        >
          <ListInput
            v-model:value="createModel.privileges"
            :placeholder="$gettext('Enter database name')"
          />
        </n-form-item>
        <n-form-item path="remark" :label="$gettext('Comment')">
          <n-input
            v-model:value="createModel.remark"
            type="textarea"
            @keydown.enter.prevent
            :placeholder="$gettext('Enter database user comment')"
          />
        </n-form-item>
      </n-form>
      <app-button type="info" block @click="handleCreate">
        {{ $gettext('Submit') }}
      </app-button>
    </n-flex>
  </app-modal>
</template>

<style scoped lang="scss"></style>
