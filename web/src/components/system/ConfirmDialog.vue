<script lang="ts" setup>
import { useGettext } from 'vue3-gettext'

import { isThenable } from '@/utils'

interface Props {
  type?: 'normal' | 'danger' | 'delete'
  countdown?: number
  content?: string
  // 声明成属性而不是事件，才能拿到处理函数返回的 Promise
  onConfirm?: () => unknown
}

const props = withDefaults(defineProps<Props>(), {
  type: 'normal',
  countdown: undefined,
  content: '',
  onConfirm: undefined,
})

const { $gettext } = useGettext()

const totalCountdown = computed(() => {
  if (typeof props.countdown === 'number') return props.countdown
  return 0
})

const remain = ref(0)
let timer: ReturnType<typeof setInterval> | null = null
const isDisabled = computed(() => remain.value > 0)

const positiveButtonType = computed(() => {
  if (props.type === 'delete' || props.type === 'danger') return 'error'
  return 'primary'
})

const computedPositiveText = computed(() => {
  const base = props.type === 'delete' ? $gettext('Delete') : $gettext('Confirm')
  return remain.value > 0 ? `${base} (${remain.value}s)` : base
})

const stop = () => {
  if (timer) {
    clearInterval(timer)
    timer = null
  }
}

const start = () => {
  stop()
  remain.value = totalCountdown.value
  if (totalCountdown.value <= 0) return
  timer = setInterval(() => {
    remain.value -= 1
    if (remain.value <= 0) stop()
  }, 1000)
}

const onUpdateShow = (show: boolean) => {
  if (show) start()
  else {
    stop()
    remain.value = 0
  }
}

// 确认后的操作未结束时，作为触发器的 AppButton 保持加载态
const pending = ref(false)
provide('confirmPending', pending)

// 不把 Promise 返回给 n-popconfirm，否则气泡会等操作结束才关闭
const onPositive = () => {
  if (isDisabled.value) return false
  const result = props.onConfirm?.()
  if (!isThenable(result)) return
  // 推迟到下一个宏任务，已经结束的 Promise 不会让触发按钮闪一下
  const timer = setTimeout(() => {
    pending.value = true
  })
  void Promise.resolve(result).finally(() => {
    clearTimeout(timer)
    pending.value = false
  })
}

onUnmounted(stop)
</script>

<template>
  <n-popconfirm
    :show-icon="false"
    :positive-button-props="{ type: positiveButtonType, disabled: isDisabled }"
    :positive-text="computedPositiveText"
    :negative-text="$gettext('Cancel')"
    @update:show="onUpdateShow"
    @positive-click="onPositive"
  >
    <template #default>
      <div class="max-w-[280px]">
        <p class="text-sm text-text-secondary">
          <slot>{{ content }}</slot>
        </p>
      </div>
    </template>
    <template #trigger>
      <slot name="trigger" />
    </template>
  </n-popconfirm>
</template>
