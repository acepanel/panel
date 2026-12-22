<script setup lang="ts">
import { NButton, NCheckbox, NDataTable, NFlex, NTag } from 'naive-ui'
import { useGettext } from 'vue3-gettext'

import container from '@/api/panel/container'
import AppButton from '@/components/system/AppButton.vue'
import { useBulkDelete } from '@/components/system/composables/useBulkDelete'
import { useConfirm } from '@/components/system/composables/useConfirm'
import { usePagedTable } from '@/components/system/composables/usePagedTable'
import { useFileStore } from '@/stores'
import { formatDateTime } from '@/utils'

const { $gettext } = useGettext()
const { confirmDelete, confirmAction } = useConfirm()
const fileStore = useFileStore()
const router = useRouter()

const forcePull = ref(false)

const createModel = ref({
  name: '',
  compose: '',
  envs: [],
})
const createModal = ref(false)

const selectedRowKeys = ref<any>([])

const updateModel = ref({
  name: '',
  compose: '',
  envs: [],
})
const updateModal = ref(false)

const upModal = ref(false)
const upComposeName = ref('')
const upCommand = ref('')

const logModal = ref(false)
const logComposeName = ref('')
const logContainers = ref<any[]>([])
const logContainer = ref('')

const logContainerOptions = computed(() =>
  logContainers.value.map((item) => ({
    label: `${item.name} (${item.state})`,
    value: item.name,
  })),
)

const handleShowLog = async (row: any) => {
  logContainers.value = await container.composeContainers(row.name)
  logContainer.value = logContainers.value[0]?.name ?? ''
  logComposeName.value = row.name
  logModal.value = true
}

const handleComposeUp = (row: any, force: boolean) => {
  upComposeName.value = row.name
  let cmd = `docker compose -f ${row.path}/docker-compose.yml up -d`
  if (force) {
    cmd += ' --pull always'
  }
  upCommand.value = cmd
  upModal.value = true
}

const handleUpComplete = () => {
  refresh()
  forcePull.value = false
}

const columns: any = [
  { type: 'selection', fixed: 'left' },
  {
    title: $gettext('Name'),
    key: 'name',
    minWidth: 150,
    resizable: true,
    ellipsis: { tooltip: true },
  },
  {
    title: $gettext('Directory'),
    key: 'path',
    minWidth: 150,
    resizable: true,
    render(row: any) {
      return h(
        NTag,
        {
          class: 'tag-ellipsis cursor-pointer hover:opacity-60',
          type: 'info',
          title: row.path,
          onClick: () => {
            if (fileStore.activeTab) fileStore.updateTabPath(fileStore.activeTabId, row.path)
            router.push({ name: 'file-index' })
          },
        },
        { default: () => row.path },
      )
    },
  },
  {
    title: $gettext('Status'),
    key: 'status',
    width: 250,
    resizable: true,
    ellipsis: { tooltip: true },
  },
  {
    title: $gettext('Creation Time'),
    key: 'created_at',
    width: 200,
    resizable: true,
    render(row: any) {
      return formatDateTime(row.created_at)
    },
  },
  {
    title: $gettext('Actions'),
    key: 'actions',
    width: 340,
    hideInExcel: true,
    render(row: any) {
      return h(NFlex, { size: 'small', align: 'center' }, () => [
        h(
          AppButton,
          {
            size: 'small',
            onClick: async () => {
              const data = await container.composeGet(row.name)
              updateModel.value = {
                name: row.name,
                compose: data.compose,
                envs: data.envs,
              }
              updateModal.value = true
            },
          },
          { default: () => $gettext('Edit') },
        ),
        h(
          AppButton,
          {
            size: 'small',
            type: 'warning',
            secondary: true,
            onClick: () => handleShowLog(row),
          },
          { default: () => $gettext('Logs') },
        ),
        h(
          NButton,
          {
            size: 'small',
            type: 'success',
            onClick: async () => {
              const ok = await confirmAction({
                type: 'info',
                title: $gettext('Confirm'),
                content: () =>
                  h(NFlex, { vertical: true }, () => [
                    $gettext('Are you sure you want to start compose %{ name }?', {
                      name: row.name,
                    }),
                    h(
                      NCheckbox,
                      {
                        checked: forcePull.value,
                        onUpdateChecked: (v) => (forcePull.value = v),
                      },
                      { default: () => $gettext('Force pull images') },
                    ),
                  ]),
              })
              if (ok) handleComposeUp(row, forcePull.value)
            },
          },
          { default: () => $gettext('Start') },
        ),
        h(
          AppButton,
          {
            size: 'small',
            type: 'warning',
            onClick: async () => {
              const ok = await confirmAction({
                type: 'warning',
                title: $gettext('Confirm'),
                content: $gettext('Are you sure you want to stop compose %{ name }?', {
                  name: row.name,
                }),
              })
              if (!ok) return
              const messageReactive = window.$message.loading($gettext('Stopping...'), {
                duration: 0,
              })
              try {
                await container.composeDown(row.name)
                refresh()
                forcePull.value = false
                window.$message.success($gettext('Stop successful'))
              } finally {
                messageReactive?.destroy()
              }
            },
          },
          { default: () => $gettext('Stop') },
        ),
        h(
          AppButton,
          {
            size: 'small',
            type: 'error',
            onClick: async () => {
              const ok = await confirmDelete({
                content: $gettext('Are you sure you want to delete compose %{ name }?', {
                  name: row.name,
                }),
              })
              if (!ok) return
              await container.composeRemove(row.name)
              refresh()
              window.$message.success($gettext('Delete successful'))
            },
          },
          { default: () => $gettext('Delete') },
        ),
      ])
    },
  },
]

const { loading, data, page, pageSize, refresh, pagination } = usePagedTable((page, pageSize) =>
  container.composeList(page, pageSize),
)

const handleCreate = async () => {
  await container.composeCreate(createModel.value)
  createModal.value = false
  createModel.value = {
    name: '',
    compose: '',
    envs: [],
  }
  refresh()
  window.$message.success($gettext('Created successfully'))
}

const handleUpdate = async () => {
  await container.composeUpdate(updateModel.value.name, updateModel.value)
  updateModal.value = false
  updateModel.value = {
    name: '',
    compose: '',
    envs: [],
  }
  refresh()
  window.$message.success($gettext('Update successful'))
}

const handleBatchDelete = useBulkDelete(
  selectedRowKeys,
  (name: string) => container.composeRemove(name),
  refresh,
  { message: $gettext('Delete successful') },
)
</script>

<template>
  <n-flex vertical :size="20">
    <n-flex>
      <n-button type="primary" @click="createModal = true">
        {{ $gettext('Create Compose') }}
      </n-button>
      <ConfirmDialog
        type="danger"
        :content="$gettext('Are you sure you want to delete the selected composes?')"
        @confirm="handleBatchDelete"
      >
        <template #trigger>
          <app-button type="error" :disabled="selectedRowKeys.length === 0" ghost>
            {{ $gettext('Delete') }}
          </app-button>
        </template>
      </ConfirmDialog>
    </n-flex>
    <n-data-table
      v-model:checked-row-keys="selectedRowKeys"
      v-model:page="page"
      v-model:pageSize="pageSize"
      striped
      remote
      :loading="loading"
      :scroll-x="1160"
      :data="data"
      :columns="columns"
      :row-key="(row: any) => row.name"
      :pagination="pagination"
    />
  </n-flex>
  <app-modal v-model:show="createModal" :title="$gettext('Create Compose')">
    <n-form :model="createModel">
      <n-form-item path="name" :label="$gettext('Compose Name')">
        <n-input v-model:value="createModel.name" type="text" />
      </n-form-item>
      <n-form-item path="compose" :label="$gettext('Compose')">
        <common-editor v-model:value="createModel.compose" lang="yaml" height="40vh" />
      </n-form-item>
      <n-form-item path="envs" :label="$gettext('Environment Variables')">
        <n-dynamic-input
          v-model:value="createModel.envs"
          preset="pair"
          :key-placeholder="$gettext('Variable Name')"
          :value-placeholder="$gettext('Variable Value')"
        />
      </n-form-item>
    </n-form>
    <app-button type="info" block @click="handleCreate">
      {{ $gettext('Submit') }}
    </app-button>
  </app-modal>
  <app-modal v-model:show="updateModal" :title="$gettext('Edit Compose')">
    <n-form :model="updateModel">
      <n-form-item path="compose" :label="$gettext('Compose')">
        <common-editor v-model:value="updateModel.compose" lang="yaml" height="40vh" />
      </n-form-item>
      <n-form-item path="envs" :label="$gettext('Environment Variables')">
        <n-dynamic-input
          v-model:value="updateModel.envs"
          preset="pair"
          :key-placeholder="$gettext('Variable Name')"
          :value-placeholder="$gettext('Variable Value')"
        />
      </n-form-item>
    </n-form>
    <app-button type="info" block @click="handleUpdate">
      {{ $gettext('Submit') }}
    </app-button>
  </app-modal>
  <app-modal v-model:show="logModal" size="lg" :title="$gettext('Logs') + ' - ' + logComposeName">
    <n-flex v-if="logContainer" vertical>
      <n-select v-model:value="logContainer" :options="logContainerOptions" filterable />
      <realtime-log :container="logContainer" />
    </n-flex>
    <n-empty v-else :description="$gettext('No containers, please start the compose first')" />
  </app-modal>
  <pty-terminal-modal
    v-model:show="upModal"
    :title="$gettext('Starting Compose') + ' - ' + upComposeName"
    :command="upCommand"
    @complete="handleUpComplete"
  />
</template>
