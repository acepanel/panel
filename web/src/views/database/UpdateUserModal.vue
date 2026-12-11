<script setup lang="ts">
import { NButton, NInput } from 'naive-ui'
import { useGettext } from 'vue3-gettext'

import database from '@/api/panel/database'
import { generateRandomString } from '@/utils'
import { databaseFeatures } from '@/utils/database'

const { $gettext } = useGettext()
const show = defineModel<boolean>('show', { type: Boolean, required: true })
const id = defineModel<number>('id', { type: Number, required: true })

const defaultModel = () => ({
  password: '',
  privileges: [] as string[],
  remark: '',
})
const updateModel = ref(defaultModel())
// 打开时读回的面板授权，提交时与当前列表求差，只发这次加上和去掉的库
const loaded = ref<string[]>([])
const others = ref<string[]>([])
const type = ref('')
const ready = ref(false)
const features = computed(() => databaseFeatures(type.value))

// 每次打开加一，丢弃之前打开时还没返回的读取结果
let seq = 0

const load = async () => {
  const current = ++seq
  updateModel.value = defaultModel()
  loaded.value = []
  others.value = []
  type.value = ''
  ready.value = false
  try {
    const data: any = await database.userGet(id.value)
    if (current !== seq) return
    loaded.value = data.privileges
    updateModel.value.privileges = [...data.privileges]
    updateModel.value.remark = data.remark
    others.value = data.others
    type.value = data.server.type
    ready.value = true
  } catch {
    // 现状读不出来时不能拿空列表当真去提交，错误已由全局提示
    if (current === seq) show.value = false
  }
}

const handleUpdate = async () => {
  const { password, remark } = updateModel.value
  // 清空的输入框不算一个库，清空即去掉
  const privileges = updateModel.value.privileges.map((name) => name.trim()).filter(Boolean)
  try {
    await database.userUpdate(id.value, {
      password,
      grant: privileges.filter((name) => !loaded.value.includes(name)),
      revoke: loaded.value.filter((name) => !privileges.includes(name)),
      remark,
    })
  } catch (error) {
    // 前面的步骤可能已生效，重读现状作为下次求差的基准，免得重发已执行过的撤权
    load()
    throw error
  } finally {
    window.$bus.emit('database-user:refresh')
  }
  show.value = false
  window.$message.success($gettext('Modified successfully'))
}

watch(show, (value) => {
  if (value) load()
})
</script>

<template>
  <app-modal v-model:show="show" :title="$gettext('Modify User')">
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
      <n-spin :show="!ready">
        <n-form :model="updateModel">
          <n-form-item path="password" :label="$gettext('Password')">
            <n-input-group>
              <n-input
                v-model:value="updateModel.password"
                type="password"
                show-password-on="click"
                @keydown.enter.prevent
                :placeholder="$gettext('Leave empty to keep the current password')"
              />
              <n-button @click="updateModel.password = generateRandomString(16)">
                {{ $gettext('Generate') }}
              </n-button>
            </n-input-group>
          </n-form-item>
          <n-form-item
            v-if="features.access === 'grant'"
            path="privileges"
            :label="$gettext('Privileges')"
          >
            <ListInput
              v-model:value="updateModel.privileges"
              :placeholder="$gettext('Enter database name')"
            />
          </n-form-item>
          <n-form-item path="remark" :label="$gettext('Comment')">
            <n-input
              v-model:value="updateModel.remark"
              type="textarea"
              @keydown.enter.prevent
              :placeholder="$gettext('Enter database user comment')"
            />
          </n-form-item>
        </n-form>
        <n-flex v-if="others.length > 0" vertical :size="4">
          <span>{{ $gettext('Others') }}</span>
          <span class="text-12px text-text-tertiary">
            {{ $gettext('Shown as reported by the database and not managed by the panel') }}
          </span>
          <n-flex vertical :size="4" class="max-h-200px overflow-auto">
            <span v-for="(line, index) in others" :key="index" class="text-13px">{{ line }}</span>
          </n-flex>
        </n-flex>
      </n-spin>
      <app-button type="info" block :disabled="!ready" @click="handleUpdate">
        {{ $gettext('Submit') }}
      </app-button>
    </n-flex>
  </app-modal>
</template>

<style scoped lang="scss"></style>
