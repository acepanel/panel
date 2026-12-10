<script setup lang="ts">
defineOptions({
  name: 'task-index',
})

import { useGettext } from 'vue3-gettext'

import CronView from '@/views/task/CronView.vue'
import TaskView from '@/views/task/TaskView.vue'

const { $gettext } = useGettext()
const route = useRoute()
const current = ref(route.query.tab === 'task' ? 'task' : 'cron')
</script>

<template>
  <PageContainer :show-footer="true">
    <template #tabs>
      <n-tabs v-model:value="current" animated>
        <n-tab name="cron" :tab="$gettext('Scheduled Tasks')" />
        <n-tab name="task" :tab="$gettext('Panel Tasks')" />
      </n-tabs>
    </template>
    <cron-view v-if="current === 'cron'" />
    <task-view v-if="current === 'task'" />
  </PageContainer>
</template>

<style scoped lang="scss"></style>
