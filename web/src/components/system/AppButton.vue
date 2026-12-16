<script setup lang="ts">
import type { Ref } from 'vue'

import { isThenable } from '@/utils'

defineOptions({ inheritAttrs: false })

type ClickHandler = (e: MouseEvent) => unknown

const props = defineProps<{
  loading?: boolean
  // 作为弹层触发器时会被合并成数组
  onClick?: ClickHandler | ClickHandler[]
}>()

// 作为 ConfirmDialog 触发按钮时同步其加载态
const confirming = inject<Ref<boolean>>('confirmPending', ref(false))
const pending = ref(false)
const busy = computed(() => props.loading || pending.value || confirming.value)

// 加载中 onClick 不触发，须在此阻止冒泡
const handleClickCapture = (e: MouseEvent) => {
  if (busy.value) e.stopPropagation()
}

// 加载态推迟到下一个宏任务，避免立即结束的处理函数闪烁
let running = false
const handleClick = async (e: MouseEvent) => {
  if (running) return
  const results = [props.onClick].flat().map((handler) => handler?.(e))
  if (!results.some(isThenable)) return
  running = true
  const timer = setTimeout(() => {
    pending.value = true
  })
  try {
    await Promise.all(results)
  } finally {
    clearTimeout(timer)
    running = false
    pending.value = false
  }
}
</script>

<template>
  <n-button
    v-bind="$attrs"
    :loading="busy"
    @click="handleClick"
    @click.capture="handleClickCapture"
  >
    <template v-for="(_, name) in $slots" #[name]="slotProps">
      <slot :name="name" v-bind="slotProps ?? {}" />
    </template>
  </n-button>
</template>
