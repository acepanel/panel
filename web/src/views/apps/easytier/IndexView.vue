<script setup lang="ts">
defineOptions({
  name: 'apps-easytier-index',
})

import easytier from '@/api/apps/easytier'

const currentTab = ref('status')
</script>

<template>
  <PageContainer :show-footer="true">
    <n-tabs v-model:value="currentTab" type="line" animated>
      <n-tab-pane name="status" :tab="$gettext('Running Status')">
        <service-status service="easytier@default" />
      </n-tab-pane>
      <n-tab-pane name="config" :tab="$gettext('Modify Configuration')">
        <config-editor-pane
          :fetch="easytier.config"
          :save="easytier.saveConfig"
          :tip="
            $gettext(
              'This modifies the EasyTier configuration file. If you do not understand the meaning of each parameter, please do not modify it randomly!',
            )
          "
        />
      </n-tab-pane>
      <n-tab-pane name="run-log" :tab="$gettext('Runtime Logs')">
        <realtime-log service="easytier@default" />
      </n-tab-pane>
    </n-tabs>
  </PageContainer>
</template>
