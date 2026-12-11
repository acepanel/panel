<script setup lang="ts">
defineOptions({
  name: 'database-index',
})

import { NButton } from 'naive-ui'
import type { Component } from 'vue'
import { useGettext } from 'vue3-gettext'

import pgadmin from '@/api/apps/pgadmin'
import phpmyadmin from '@/api/apps/phpmyadmin'
import app from '@/api/panel/app'
import database from '@/api/panel/database'
import { useBus } from '@/components/system/composables/useBus'
import { renderLocalIcon } from '@/utils'
import { DATABASE_TYPES, databaseFeatures } from '@/utils/database'
import CreateDatabaseModal from '@/views/database/CreateDatabaseModal.vue'
import CreateUserModal from '@/views/database/CreateUserModal.vue'
import DatabaseList from '@/views/database/DatabaseList.vue'
import ElasticsearchDataView from '@/views/database/ElasticsearchDataView.vue'
import RedisDataView from '@/views/database/RedisDataView.vue'
import ServerList from '@/views/database/ServerList.vue'
import ServerModal from '@/views/database/ServerModal.vue'
import UserList from '@/views/database/UserList.vue'

const { $gettext } = useGettext()
const currentTab = ref('')
const keyword = ref('')

const createDatabaseModalShow = ref(false)
const createUserModalShow = ref(false)
const createServerModalShow = ref(false)

const phpMyAdminIcon = renderLocalIcon('app', 'phpmyadmin', { size: 16 })
const pgAdminIcon = renderLocalIcon('app', 'pgadmin', { size: 16 })

const phpMyAdminInstalled = ref(false)
const phpMyAdminLoading = ref(false)

const pgAdminInstalled = ref(false)

useRequest(app.isInstalled('phpmyadmin')).onSuccess(({ data }: any) => {
  phpMyAdminInstalled.value = data
})
useRequest(app.isInstalled('pgadmin')).onSuccess(({ data }: any) => {
  pgAdminInstalled.value = data
})

// 没有库列表、只浏览数据的类型
const dataViews: Record<string, Component> = {
  redis: RedisDataView,
  elasticsearch: ElasticsearchDataView,
}

const servers = ref<any[]>([])

// 类型标签页只列已添加服务器、且有库列表或数据浏览页的类型
const typeTabs = computed(() => {
  const available = new Set(servers.value.map((item: any) => item.type))
  return DATABASE_TYPES.filter(
    (type) => available.has(type) && (databaseFeatures(type).databases || type in dataViews),
  )
})
// n-tabs 对动态增删子 tab 不会重算指示条位置，用 key 强制重挂
const tabsKey = computed(() => typeTabs.value.join(','))
const features = computed(() => databaseFeatures(currentTab.value))
const mysqlServers = computed(() => servers.value.filter((item: any) => item.type === 'mysql'))
const postgresqlServers = computed(() =>
  servers.value.filter((item: any) => item.type === 'postgresql'),
)

const refreshServers = () => {
  useRequest(database.serverList(1, 10000)).onSuccess(({ data }: any) => {
    servers.value = data.items || []
    // 未初始化或停留在已消失的类型标签时定位到第一个可用类型
    if (
      !currentTab.value ||
      (DATABASE_TYPES.includes(currentTab.value) && !typeTabs.value.includes(currentTab.value))
    ) {
      currentTab.value = typeTabs.value[0] ?? 'server'
    }
  })
}

onMounted(() => {
  refreshServers()
})

useBus('database-server:refresh', refreshServers)

const serverOptions = computed(() =>
  mysqlServers.value.map((item: any) => ({ label: item.name, key: item.id })),
)

const handlePhpMyAdmin = (serverID: number) => {
  phpMyAdminLoading.value = true
  useRequest(phpmyadmin.login(serverID))
    .onSuccess(({ data }: any) => {
      window.open(
        `${data.https ? 'https' : 'http'}://${window.location.hostname}:${data.port}/${data.path}/`,
        '_blank',
      )
    })
    .onComplete(() => {
      phpMyAdminLoading.value = false
    })
}

const handlePgAdmin = async () => {
  const data = await pgadmin.login()
  window.open(
    `${data.https ? 'https' : 'http'}://${window.location.hostname}:${data.port}/`,
    '_blank',
  )
}
</script>

<template>
  <PageContainer :show-footer="true">
    <template #tabs>
      <n-tabs :key="tabsKey" v-model:value="currentTab" animated>
        <n-tab
          v-for="type in typeTabs"
          :key="type"
          :name="type"
          :tab="databaseFeatures(type).label"
        />
        <n-tab name="user" :tab="$gettext('User')" />
        <n-tab name="server" :tab="$gettext('Server')" />
      </n-tabs>
    </template>
    <n-flex vertical>
      <n-flex v-if="!dataViews[currentTab]" justify="space-between">
        <n-flex>
          <!-- 以文件登记的服务器本身就是一个库，不能再建库 -->
          <n-button
            v-if="features.databases && !features.file"
            type="primary"
            @click="createDatabaseModalShow = true"
          >
            {{ $gettext('Create Database') }}
          </n-button>
          <template v-if="currentTab === 'mysql' && phpMyAdminInstalled && mysqlServers.length > 0">
            <n-dropdown
              v-if="mysqlServers.length > 1"
              :options="serverOptions"
              trigger="click"
              :disabled="phpMyAdminLoading"
              @select="handlePhpMyAdmin"
            >
              <n-button :loading="phpMyAdminLoading" :disabled="phpMyAdminLoading">
                <template #icon>
                  <component :is="phpMyAdminIcon" />
                </template>
                phpMyAdmin
              </n-button>
            </n-dropdown>
            <n-button
              v-else
              :loading="phpMyAdminLoading"
              :disabled="phpMyAdminLoading"
              @click="handlePhpMyAdmin(mysqlServers[0].id)"
            >
              <template #icon>
                <component :is="phpMyAdminIcon" />
              </template>
              phpMyAdmin
            </n-button>
          </template>
          <app-button
            v-if="currentTab === 'postgresql' && pgAdminInstalled && postgresqlServers.length > 0"
            @click="handlePgAdmin"
          >
            <template #icon>
              <component :is="pgAdminIcon" />
            </template>
            pgAdmin
          </app-button>
          <n-button v-if="currentTab === 'user'" type="primary" @click="createUserModalShow = true">
            {{ $gettext('Create User') }}
          </n-button>
          <n-button
            v-if="currentTab === 'server'"
            type="primary"
            @click="createServerModalShow = true"
          >
            {{ $gettext('Add Server') }}
          </n-button>
        </n-flex>
        <n-input
          v-if="features.databases"
          v-model:value="keyword"
          :placeholder="$gettext('Search')"
          clearable
          class="md:!w-60"
        />
      </n-flex>
      <database-list
        v-if="features.databases"
        :key="currentTab"
        :type="currentTab"
        :keyword="keyword"
      />
      <component :is="dataViews[currentTab]" v-if="dataViews[currentTab]" :servers="servers" />
      <user-list v-if="currentTab === 'user'" />
      <server-list v-if="currentTab === 'server'" />
    </n-flex>
  </PageContainer>
  <create-database-modal
    v-model:show="createDatabaseModalShow"
    :type="currentTab"
    :servers="servers"
  />
  <create-user-modal v-model:show="createUserModalShow" :servers="servers" />
  <server-modal v-model:show="createServerModalShow" />
</template>
