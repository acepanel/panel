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

// 当前选中服务器的类型能力，决定是否显示 Host 与授权库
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

// 监听 hostType 变化，同步到 createModel.host
watch(hostType, (val) => {
  if (val !== 'specific') {
    createModel.value.host = val
  } else {
    createModel.value.host = ''
  }
})

const handleCreate = async () => {
  // 隐藏的字段不提交，以免切换服务器后残留的值发给不支持它的引擎；清空的输入框不算一个库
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
    // 失败时账号可能已经建出来并落了记录，列表照样刷新
    window.$bus.emit('database-user:refresh')
  }
  show.value = false
  window.$message.success($gettext('Created successfully'))
}

watch(
  () => show.value,
  (value) => {
    if (value) {
      // 弹窗复用同一实例，重新打开时重置表单，避免残留上次创建的用户信息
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
