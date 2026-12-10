<script setup lang="ts">
import { NButton, NDataTable, NFlex, NSwitch, NTag } from 'naive-ui'
import { useGettext } from 'vue3-gettext'

import cron from '@/api/panel/cron'
import file from '@/api/panel/file'
import CronPreview from '@/components/common/CronPreview.vue'
import AppButton from '@/components/system/AppButton.vue'
import { useBulkDelete } from '@/components/system/composables/useBulkDelete'
import { useConfirm } from '@/components/system/composables/useConfirm'
import { usePagedTable } from '@/components/system/composables/usePagedTable'
import { decodeBase64, formatDateTime } from '@/utils'
import CreateModal from '@/views/task/CreateModal.vue'

const { $gettext } = useGettext()
const { confirmDelete } = useConfirm()
const logPath = ref('')
const logModal = ref(false)
const logModalRef = ref<{ clear: () => void } | null>(null)

const handleClearLog = async () => {
  if (!logPath.value) return
  await file.truncate(logPath.value)
  logModalRef.value?.clear()
  window.$message.success($gettext('Cleared successfully'))
}
const runModal = ref(false)
const runCommand = ref('')
const runTaskName = ref('')

const formModal = ref(false)
// 弹窗挂载时就会加载下拉选项，首次打开前不挂载
const formMounted = ref(false)
const editData = ref<any>(null)
const selectedRowKeys = ref<any[]>([])

const columns: any = [
  { type: 'selection', fixed: 'left' },
  {
    title: $gettext('Task Name'),
    key: 'name',
    minWidth: 150,
    resizable: true,
    ellipsis: { tooltip: true },
  },
  {
    title: $gettext('Task Type'),
    key: 'type',
    width: 200,
    resizable: true,
    render(row: any) {
      const typeMap: Record<
        string,
        { type: 'default' | 'error' | 'warning' | 'success' | 'info' | 'primary'; label: string }
      > = {
        shell: { type: 'warning', label: $gettext('Run Script') },
        backup: { type: 'success', label: $gettext('Backup Data') },
        url: { type: 'default', label: $gettext('Access URL') },
        synctime: { type: 'primary', label: $gettext('Sync Time') },
      }
      const info = typeMap[row.type] || { type: 'info' as const, label: $gettext('Log Rotation') }
      return h(NTag, { type: info.type }, { default: () => info.label })
    },
  },
  {
    title: $gettext('Enabled'),
    key: 'status',
    width: 120,
    resizable: true,
    render(row: any) {
      return h(NSwitch, {
        size: 'small',
        rubberBand: false,
        value: row.status,
        loading: switching.has(row.id),
        onUpdateValue: () => handleStatusChange(row),
      })
    },
  },
  {
    title: $gettext('Task Schedule'),
    key: 'time',
    width: 300,
    resizable: true,
    ellipsis: { tooltip: true },
    render(row: any) {
      return h(CronPreview, { cron: row.time })
    },
  },
  {
    title: $gettext('Creation Time'),
    key: 'created_at',
    width: 200,
    resizable: true,
    ellipsis: { tooltip: true },
    render(row: any): string {
      return formatDateTime(row.created_at)
    },
  },
  {
    title: $gettext('Last Update Time'),
    key: 'updated_at',
    width: 200,
    ellipsis: { tooltip: true },
    render(row: any): string {
      return formatDateTime(row.updated_at)
    },
  },
  {
    title: $gettext('Actions'),
    key: 'actions',
    width: 350,
    hideInExcel: true,
    render(row: any) {
      return h(NFlex, { size: 'small', align: 'center' }, () => [
        h(
          AppButton,
          {
            size: 'small',
            type: 'success',
            secondary: true,
            onClick: () => handleRun(row),
          },
          { default: () => $gettext('Run') },
        ),
        h(
          NButton,
          {
            size: 'small',
            type: 'warning',
            secondary: true,
            onClick: () => {
              logPath.value = row.log
              logModal.value = true
            },
          },
          { default: () => $gettext('Logs') },
        ),
        h(
          AppButton,
          {
            size: 'small',
            type: 'primary',
            onClick: () => handleEdit(row),
          },
          { default: () => $gettext('Edit') },
        ),
        h(
          AppButton,
          {
            size: 'small',
            type: 'error',
            onClick: async () => {
              const ok = await confirmDelete({
                content: $gettext('Are you sure you want to delete this task?'),
              })
              if (ok) await handleDelete(row.id)
            },
          },
          { default: () => $gettext('Delete') },
        ),
      ])
    },
  },
]

const { loading, data, page, pageSize, refresh, pagination } = usePagedTable((page, pageSize) =>
  cron.list(page, pageSize),
)

const switching = reactive(new Set<number>())

const handleStatusChange = (row: any) => {
  switching.add(row.id)
  useRequest(cron.status(row.id, !row.status))
    .onSuccess(() => {
      row.status = !row.status
      window.$message.success($gettext('Modified successfully'))
    })
    .onComplete(() => switching.delete(row.id))
}

const handleRun = async (row: any) => {
  const data = await cron.get(row.id)
  runTaskName.value = row.name
  runCommand.value = `bash '${data.shell}'`
  runModal.value = true
}

// data 为 null 时是创建
const openForm = async (data: any) => {
  // 编辑请求返回前可能已打开创建弹窗，此时换掉 editData 不会重填表单
  if (formModal.value) return
  editData.value = data
  if (!formMounted.value) {
    formMounted.value = true
    // 挂载后再打开，首次打开才有入场动画
    await nextTick()
  }
  formModal.value = true
}

const handleEdit = async (row: any) => {
  const data = await cron.get(row.id)
  if (data.type === 'shell') {
    data.script = decodeBase64((await file.content(data.shell)).content)
  }
  await openForm(data)
}

const handleDelete = async (id: number) => {
  await cron.delete(id)
  refresh()
  window.$message.success($gettext('Deleted successfully'))
}

const bulkDelete = useBulkDelete(selectedRowKeys, (id: number) => cron.delete(id), refresh)
</script>

<template>
  <n-flex vertical>
    <n-flex>
      <n-button type="primary" @click="openForm(null)">
        {{ $gettext('Create Task') }}
      </n-button>
      <ConfirmDialog
        type="delete"
        :content="$gettext('Are you sure you want to delete the selected tasks?')"
        @confirm="bulkDelete"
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
      :scroll-x="1600"
      :loading="loading"
      :columns="columns"
      :data="data"
      :row-key="(row: any) => row.id"
      :pagination="pagination"
    />
  </n-flex>
  <realtime-log-modal
    ref="logModalRef"
    v-model:show="logModal"
    :path="logPath"
    clearable
    @clear="handleClearLog"
  />
  <create-modal
    v-if="formMounted"
    v-model:show="formModal"
    :edit-data="editData"
    @saved="refresh"
  />
  <pty-terminal-modal
    v-model:show="runModal"
    :title="$gettext('Run Task - %{ name }', { name: runTaskName })"
    :command="runCommand"
  />
</template>
