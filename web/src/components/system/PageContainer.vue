<script lang="ts" setup>
interface Props {
  showFooter?: boolean
  flex?: boolean
  bare?: boolean
}

const props = withDefaults(defineProps<Props>(), {
  showFooter: false,
  flex: false,
  bare: false,
})

const slots = defineSlots<{
  tabs?: () => any
  default?: () => any
}>()

// 不能用 min-height，会让内容溢出卡片
const bodyClass = computed(() => {
  if (props.flex) return 'flex-1 min-h-0'
  return props.showFooter ? 'flex-1 lt-md:basis-full lt-md:shrink-0' : 'flex-1'
})
</script>

<template>
  <transition appear mode="out-in" name="fade-slide">
    <section class="cus-scroll-y page-container">
      <header v-if="slots.tabs">
        <n-card size="small">
          <slot name="tabs" />
        </n-card>
      </header>

      <div v-if="bare" class="flex flex-col gap-1" :class="bodyClass">
        <slot />
      </div>
      <n-card
        v-else
        :class="bodyClass"
        :content-class="flex ? 'flex flex-col min-h-0 h-full' : undefined"
      >
        <slot />
      </n-card>

      <!-- flex 页面没有页面滚动，手机上隐藏页脚 -->
      <AppFooter v-if="showFooter" class="mt-auto pt-5" :class="{ 'lt-md:hidden': flex }" />
    </section>
  </transition>
</template>
