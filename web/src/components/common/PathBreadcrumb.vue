<script setup lang="ts">
import copy2clipboard from '@vavt/copy2clipboard'
import type { InputInst } from 'naive-ui'
import { useGettext } from 'vue3-gettext'

import { checkPath } from '@/utils/file'

const path = defineModel<string>('path', { type: String, required: true })

const { $gettext } = useGettext()

const isInput = ref(false)
const inputRef = ref<InputInst | null>(null)
const input = ref('')
const crumbRef = ref<HTMLElement | null>(null)

const segments = computed(() => path.value.split('/').filter(Boolean))

// 写入相同值也可能触发 defineModel 的更新事件
const update = (value: string) => {
  if (value !== path.value) path.value = value
}

const handleInput = () => {
  isInput.value = true
  nextTick(() => {
    inputRef.value?.focus()
  })
}

// 失焦时补全前导 / 并去掉尾部 /
const handleBlur = () => {
  const trimmed = input.value.trim().replace(/\/+$/, '')
  const full = trimmed.startsWith('/') ? trimmed : '/' + trimmed
  if (!checkPath(full.slice(1))) {
    window.$message.error($gettext('Invalid path'))
    return
  }

  isInput.value = false
  update(full)
}

const handleCopy = async () => {
  try {
    await copy2clipboard(path.value)
    window.$message.success($gettext('Path copied to clipboard'))
  } catch {
    window.$message.error($gettext('Failed to copy path'))
  }
}

const setPath = (index: number) => {
  update('/' + segments.value.slice(0, index + 1).join('/'))
}

watch(
  path,
  (value) => {
    input.value = value
  },
  { immediate: true },
)

// 切换目录后滚到末尾显示当前目录
watch([crumbRef, path], ([el]) => el?.scrollTo({ left: el.scrollWidth }), {
  flush: 'post',
})
</script>

<template>
  <n-input-group>
    <n-tag
      v-if="!isInput"
      size="large"
      class="path-tag flex-1 min-w-0"
      @click="handleInput"
      @dblclick="handleCopy"
    >
      <div ref="crumbRef" class="path-crumb">
        <n-breadcrumb separator=">">
          <n-breadcrumb-item @click.stop="setPath(-1)">
            {{ $gettext('Root Directory') }}
          </n-breadcrumb-item>
          <n-breadcrumb-item
            v-for="(item, index) in segments"
            :key="index"
            @click.stop="setPath(index)"
          >
            {{ item }}
          </n-breadcrumb-item>
        </n-breadcrumb>
      </div>
    </n-tag>
    <n-input
      v-else
      ref="inputRef"
      v-model:value="input"
      @keyup.enter="handleBlur"
      @blur="handleBlur"
    />
  </n-input-group>
</template>

<style scoped lang="scss">
.path-tag :deep(.n-tag__content) {
  min-width: 0;
}

// 目录过深时横向滚动而不截断
.path-crumb {
  overflow-x: auto;
  scrollbar-width: none;

  &::-webkit-scrollbar {
    display: none;
  }
}
</style>
