<script setup lang="ts">
defineOptions({
  name: 'KeyValueEditor',
})

const props = withDefaults(
  defineProps<{
    modelValue: Record<string, string>
    keyPlaceholder?: string
    valuePlaceholder?: string
    addButtonText?: string
    defaultKeyPrefix?: string
    defaultValue?: string
    /** 仅用于显示 */
    separator?: string
    valueType?: 'text' | 'password'
    showPasswordToggle?: boolean
  }>(),
  {
    defaultKeyPrefix: 'key',
    defaultValue: '',
    separator: '=',
    valueType: 'text',
    showPasswordToggle: false,
  },
)

const emit = defineEmits<{
  'update:modelValue': [value: Record<string, string>]
}>()

// 优先用前缀本身，冲突时追加序号
const generateUniqueKey = () => {
  const data = props.modelValue || {}
  const prefix = props.defaultKeyPrefix
  if (data[prefix] === undefined) return prefix
  let i = 1
  while (data[`${prefix}${i}`] !== undefined) {
    i++
  }
  return `${prefix}${i}`
}

const addItem = () => {
  const data = { ...props.modelValue }
  const key = generateUniqueKey()
  data[key] = props.defaultValue
  emit('update:modelValue', data)
}

const updateKey = (oldKey: string, newKey: string) => {
  if (!newKey || newKey === oldKey) return
  if (props.modelValue[newKey] !== undefined) return

  const data = { ...props.modelValue }
  data[newKey] = data[oldKey] ?? ''
  delete data[oldKey]
  emit('update:modelValue', data)
}

const updateValue = (key: string, value: string) => {
  const data = { ...props.modelValue }
  data[key] = value
  emit('update:modelValue', data)
}

const removeItem = (key: string) => {
  const data = { ...props.modelValue }
  delete data[key]
  emit('update:modelValue', data)
}
</script>

<template>
  <n-flex vertical :size="8" w-full>
    <!-- 手机上键独占一行，组间加大间距以区分归属 -->
    <n-flex
      v-for="(value, key) in modelValue"
      :key="String(key)"
      :size="8"
      align="center"
      class="pb-2 md:pb-0"
    >
      <n-input
        :default-value="String(key)"
        :placeholder="keyPlaceholder ?? $gettext('Key')"
        class="flex-[1_1_100%] md:flex-1"
        @blur="(e: FocusEvent) => updateKey(String(key), (e.target as HTMLInputElement).value)"
      />
      <span class="shrink-0 hidden md:inline">{{ separator }}</span>
      <n-input
        :default-value="String(value)"
        :type="valueType"
        :show-password-on="showPasswordToggle ? 'click' : undefined"
        :placeholder="valuePlaceholder ?? $gettext('Value')"
        flex-1
        @blur="(e: FocusEvent) => updateValue(String(key), (e.target as HTMLInputElement).value)"
      />
      <n-button type="error" secondary size="small" flex-shrink-0 @click="removeItem(String(key))">
        {{ $gettext('Remove') }}
      </n-button>
    </n-flex>
    <n-button dashed size="small" @click="addItem">
      {{ addButtonText ?? $gettext('Add') }}
    </n-button>
  </n-flex>
</template>
