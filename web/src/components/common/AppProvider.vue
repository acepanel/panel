<script lang="ts" setup>
import { useWindowWidth } from '@/components/system/composables/useResponsive'
import { naiveBreakpoints } from '@/design'
import { useThemeStore } from '@/stores'

const themeStore = useThemeStore()

themeStore.applyDarkClass()

watch(
  () => themeStore.darkMode,
  () => themeStore.applyDarkClass(),
  { immediate: true },
)

// 首次渲染前即判定，避免手机先按桌面布局渲染
const windowWidth = useWindowWidth()
watch(windowWidth, (width) => themeStore.setIsMobile(width < naiveBreakpoints.m), {
  immediate: true,
})
</script>

<template>
  <n-config-provider
    :theme="themeStore.naiveTheme"
    :theme-overrides="themeStore.naiveThemeOverrides"
    :locale="themeStore.naiveLocale"
    :date-locale="themeStore.naiveDateLocale"
    :breakpoints="naiveBreakpoints"
    wh-full
  >
    <slot />
  </n-config-provider>
</template>
