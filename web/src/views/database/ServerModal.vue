<script setup lang="ts">
import { useGettext } from 'vue3-gettext'

import database from '@/api/panel/database'
import { dirname } from '@/utils'
import { DATABASE_TYPES, databaseFeatures } from '@/utils/database'

const { $gettext } = useGettext()

const show = defineModel<boolean>('show', { type: Boolean, required: true })
// 修改时传入列表行，直接回填
const props = defineProps<{
  server?: any
}>()

const isEdit = computed(() => !!props.server)

const defaultType = DATABASE_TYPES[0]!

const defaultModel = () => ({
  name: '',
  host: '127.0.0.1',
  port: databaseFeatures(defaultType).port,
  username: '',
  password: '',
  remark: '',
})

const type = ref(defaultType)
const model = ref(defaultModel())
const features = computed(() => databaseFeatures(type.value))

const typeOptions = DATABASE_TYPES.map((value) => ({ label: databaseFeatures(value).label, value }))

// 切换类型时自动更新端口和主机
const handleTypeChange = (value: string) => {
  const { port, file } = databaseFeatures(value)
  model.value.port = port
  model.value.host = file ? '' : '127.0.0.1'
}

watch(show, (val) => {
  if (!val) return
  const server = props.server
  type.value = server?.type ?? defaultType
  model.value = server
    ? {
        name: server.name,
        host: server.host,
        port: server.port,
        username: server.username,
        password: server.password,
        remark: server.remark,
      }
    : defaultModel()
})

const showPathSelector = ref(false)
const pathSelectorPath = ref('/')

const handleSubmit = async () => {
  if (isEdit.value) {
    // 名字和类型创建后不可改，更新接口不接收
    const { host, port, username, password, remark } = model.value
    await database.serverUpdate(props.server.id, { host, port, username, password, remark })
  } else {
    await database.serverCreate({ ...model.value, type: type.value })
  }
  show.value = false
  window.$message.success(
    isEdit.value ? $gettext('Modified successfully') : $gettext('Added successfully'),
  )
  window.$bus.emit('database-server:refresh')
}
</script>

<template>
  <app-modal
    v-model:show="show"
    :title="isEdit ? $gettext('Modify Server') : $gettext('Add Server')"
  >
    <n-form :model="model">
      <n-form-item path="type" :label="$gettext('Type')">
        <n-select
          v-model:value="type"
          :disabled="isEdit"
          @keydown.enter.prevent
          :placeholder="$gettext('Select type')"
          :options="typeOptions"
          @update:value="handleTypeChange"
        />
      </n-form-item>
      <n-form-item path="name" :label="$gettext('Name')">
        <n-input
          v-model:value="model.name"
          :disabled="isEdit"
          type="text"
          @keydown.enter.prevent
          :placeholder="$gettext('Enter database server name')"
        />
      </n-form-item>
      <template v-if="features.file">
        <n-form-item path="host" :label="$gettext('File Path')">
          <n-input-group>
            <n-input
              v-model:value="model.host"
              type="text"
              @keydown.enter.prevent
              :placeholder="$gettext('Enter SQLite database file path, e.g. /data/app.db')"
            />
            <n-button
              type="primary"
              ghost
              @click="
                () => {
                  pathSelectorPath = dirname(model.host)
                  showPathSelector = true
                }
              "
            >
              {{ $gettext('Select') }}
            </n-button>
          </n-input-group>
        </n-form-item>
      </template>
      <template v-else>
        <n-grid cols="1 m:24" responsive="screen">
          <n-form-item-gi :span="15" path="host" :label="$gettext('Host')">
            <n-input
              v-model:value="model.host"
              type="text"
              @keydown.enter.prevent
              :placeholder="$gettext('Enter database server host')"
            />
          </n-form-item-gi>
          <n-gi :span="2" />
          <n-form-item-gi :span="7" path="port" :label="$gettext('Port')">
            <n-input-number
              w-full
              v-model:value="model.port"
              @keydown.enter.prevent
              :placeholder="$gettext('Enter database server port')"
            />
          </n-form-item-gi>
        </n-grid>
        <n-form-item path="username" :label="$gettext('Username')">
          <n-input
            v-model:value="model.username"
            type="text"
            @keydown.enter.prevent
            :placeholder="$gettext('Enter database server username')"
          />
        </n-form-item>
        <n-form-item path="password" :label="$gettext('Password')">
          <n-input
            v-model:value="model.password"
            type="password"
            show-password-on="click"
            @keydown.enter.prevent
            :placeholder="$gettext('Enter database server password')"
          />
        </n-form-item>
      </template>
      <n-form-item path="remark" :label="$gettext('Comment')">
        <n-input
          v-model:value="model.remark"
          type="textarea"
          @keydown.enter.prevent
          :placeholder="$gettext('Enter database server comment')"
        />
      </n-form-item>
    </n-form>
    <app-button type="info" block @click="handleSubmit">
      {{ $gettext('Submit') }}
    </app-button>
  </app-modal>
  <path-selector
    v-model:show="showPathSelector"
    v-model:path="pathSelectorPath"
    :dir="false"
    @select="(path: string) => (model.host = path)"
  />
</template>
