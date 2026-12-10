<script setup lang="ts">
defineOptions({
  name: 'backup-index',
})

import { useGettext } from 'vue3-gettext'

import app from '@/api/panel/app'
import ListView from '@/views/backup/ListView.vue'
import StorageView from '@/views/backup/StorageView.vue'

const { $gettext } = useGettext()
const currentTab = ref('website')

// 数据库类备份按对应应用是否安装显示，任一 slug 已安装即可，MySQL 兼容 MariaDB 和 Percona
const databaseTypes = [
  { name: 'mysql', label: 'MySQL', slugs: 'mysql,mariadb,percona' },
  { name: 'postgresql', label: 'PostgreSQL', slugs: 'postgresql' },
  { name: 'clickhouse', label: 'ClickHouse', slugs: 'clickhouse' },
  { name: 'redis', label: 'Redis', slugs: 'redis' },
  { name: 'valkey', label: 'Valkey', slugs: 'valkey' },
]
const installed = reactive(new Set<string>())
for (const { name, slugs } of databaseTypes) {
  useRequest(app.isInstalled(slugs)).onSuccess(({ data }) => {
    if (data) installed.add(name)
  })
}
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
