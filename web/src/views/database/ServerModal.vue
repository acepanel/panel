<script setup lang="ts">
import { useGettext } from 'vue3-gettext'

import database from '@/api/panel/database'
import { dirname } from '@/utils'
import { DATABASE_TYPES, databaseFeatures } from '@/utils/database'

const { $gettext } = useGettext()

const show = defineModel<boolean>('show', { type: Boolean, required: true })
const props = defineProps<{
  editId?: number
}>()

const isEdit = computed(() => !!props.editId)
const loading = ref(false)

const defaultType = DATABASE_TYPES[0]!

const defaultModel = () => ({
  name: '',
  host: '127.0.0.1',
  port: databaseFeatures(defaultType).port,
  username: '',
  password: '',
  remark: '',
})

// 类型只在创建时提交，更新接口不接收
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
  type.value = defaultType
  model.value = defaultModel()
  if (!props.editId) return
  loading.value = true
  useRequest(database.serverGet(props.editId))
    .onSuccess(({ data }: { data: any }) => {
      type.value = data.type
      model.value = {
        name: data.name,
        host: data.host,
        port: data.port,
        username: data.username,
        password: data.password,
        remark: data.remark,
      }
    })
    .onComplete(() => {
      loading.value = false
    })
})

const showPathSelector = ref(false)
const pathSelectorPath = ref('/')

const handleSubmit = async () => {
  await (isEdit.value
    ? database.serverUpdate(props.editId!, model.value)
    : database.serverCreate({ ...model.value, type: type.value }))
  show.value = false
  window.$message.success(
    isEdit.value ? $gettext('Modified successfully') : $gettext('Added successfully'),
  )
  window.$bus.emit('database-user:refresh')
  window.$bus.emit('database-server:refresh')
}
</script>

<template>
  <app-modal
    v-model:show="show"
    :title="isEdit ? $gettext('Modify Server') : $gettext('Add Server')"
  >
    <n-spin :show="loading">
      <n-form :model="model">
        <n-form-item v-if="!isEdit" path="type" :label="$gettext('Type')">
          <n-select
            v-model:value="type"
            @keydown.enter.prevent
            :placeholder="$gettext('Select type')"
            :options="typeOptions"
            @update:value="handleTypeChange"
          />
        </n-form-item>
        <n-form-item path="name" :label="$gettext('Name')">
          <n-input
            v-model:value="model.name"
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
    </n-spin>
    <app-button type="info" block :disabled="loading" @click="handleSubmit">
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
