<script setup lang="ts">
/** 粘贴含分隔符的文本时自动拆分成多项 */
defineOptions({
  name: 'ListInput',
})

const props = withDefaults(
  defineProps<{
    placeholder?: string
    disabled?: boolean
    /** 粘贴内容的拆分规则 */
    separator?: RegExp
  }>(),
  {
    placeholder: '',
    disabled: false,
    separator: () => /[\s,;]+/,
  },
)

const value = defineModel<string[]>('value', { default: () => [] })

const items = computed({
  get: () => (value.value.length ? value.value : ['']),
  set: (next: string[]) => {
    value.value = next
  },
})

// 展开成多项并去重，拆不出时返回 false
const expand = (index: number, text: string) => {
  const parts = text
    .split(props.separator)
    .map((item) => item.trim())
    .filter(Boolean)
  if (parts.length < 2) return false

  const next = [...items.value]
  next.splice(index, 1, ...parts)
  items.value = [...new Set(next.filter(Boolean))]
  return true
}

const updateItem = (index: number, item: string) => {
  if (expand(index, item)) return
  const next = [...items.value]
  next[index] = item
  items.value = next
}

// 粘贴时直接拆分，避免先拼成一行再拆的闪烁
const handlePaste = (e: ClipboardEvent, index: number) => {
  if (expand(index, e.clipboardData?.getData('text') ?? '')) {
    e.preventDefault()
  }
}
</script>

<template>
  <!-- 自定义插槽时新增项默认为 null -->
  <n-dynamic-input v-model:value="items" :disabled="disabled" :on-create="() => ''">
    <template #default="{ index }">
      <n-input
        :value="items[index]"
        :disabled="disabled"
        :placeholder="placeholder"
        @update:value="(item: string) => updateItem(index, item)"
        @paste="(e: ClipboardEvent) => handlePaste(e, index)"
      />
    </template>
  </n-dynamic-input>
</template>
