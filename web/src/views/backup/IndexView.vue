<script setup lang="ts">
defineOptions({
  name: 'backup-index',
})

import { useGettext } from 'vue3-gettext'

import { databaseTypes, useBackupTypes } from '@/views/backup/composables/useBackupSources'
import ListView from '@/views/backup/ListView.vue'
import StorageView from '@/views/backup/StorageView.vue'

const { $gettext } = useGettext()
const currentTab = ref('website')

const installed = useBackupTypes()
const installedTypes = computed(() => databaseTypes.filter(({ name }) => installed.has(name)))
</script>

<template>
  <PageContainer :show-footer="true">
    <template #tabs>
      <n-tabs v-model:value="currentTab" animated>
        <n-tab name="website" :tab="$gettext('Website')" />
        <n-tab
          v-for="item in installedTypes"
          :key="item.name"
          :name="item.name"
          :tab="item.label"
        />
        <n-tab name="storage" :tab="$gettext('Storage')" />
      </n-tabs>
    </template>
    <list-view v-if="currentTab !== 'storage'" v-model:type="currentTab" />
    <storage-view v-else />
  </PageContainer>
</template>
