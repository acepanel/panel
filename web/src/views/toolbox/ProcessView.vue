<script setup lang="ts">
import type { DropdownOption } from 'naive-ui'
import { NTag } from 'naive-ui'
import { useGettext } from 'vue3-gettext'

import process, { type ProcessListParams } from '@/api/panel/process'
import { useConfirm } from '@/components/system/composables/useConfirm'
import { usePagedTable } from '@/components/system/composables/usePagedTable'
import { useRemoteSort } from '@/components/system/composables/useRemoteSort'
import { useResponsive } from '@/components/system/composables/useResponsive'
import { formatBytes, formatDateTime, formatPercent } from '@/utils'

const { $gettext } = useGettext()
const { isMobile } = useResponsive()
const { confirmAction } = useConfirm()

const { sortState, sortParams, sortOrderOf, handleSorterChange } = useRemoteSort()

const statusFilter = ref<string>('')
const keyword = ref<string>('')

const showDropdown = ref(false)
const selectedRow = ref<any>(null)
const dropdownX = ref(0)
const dropdownY = ref(0)

const detailModal = ref(false)
const detailLoading = ref(false)
const processDetail = ref<any>(null)

const SIGNALS = {
  SIGHUP: 1,
  SIGINT: 2,
  SIGKILL: 9,
  SIGTERM: 15,
  SIGCONT: 18,
  SIGSTOP: 19,
  SIGUSR1: 10,
  SIGUSR2: 12,
}

const statusOptions = [
  { label: $gettext('All Status'), value: '' },
  { label: $gettext('Running'), value: 'R' },
  { label: $gettext('Sleeping'), value: 'S' },
  { label: $gettext('Stopped'), value: 'T' },
  { label: $gettext('Idle'), value: 'I' },
  { label: $gettext('Zombie'), value: 'Z' },
  { label: $gettext('Waiting'), value: 'W' },
  { label: $gettext('Locked'), value: 'L' },
]

const actionOptions: DropdownOption[] = [
  { label: $gettext('View Details'), key: 'detail' },
  { type: 'divider', key: 'd1' },
  { label: $gettext('Terminate (SIGTERM)'), key: 'sigterm' },
  { label: $gettext('Kill (SIGKILL)'), key: 'sigkill' },
  { type: 'divider', key: 'd2' },
  { label: $gettext('Stop (SIGSTOP)'), key: 'sigstop' },
  { label: $gettext('Continue (SIGCONT)'), key: 'sigcont' },
  { type: 'divider', key: 'd3' },
  { label: $gettext('Interrupt (SIGINT)'), key: 'sigint' },
  { label: $gettext('Hang Up (SIGHUP)'), key: 'sighup' },
  { label: $gettext('User Signal 1 (SIGUSR1)'), key: 'sigusr1' },
  { label: $gettext('User Signal 2 (SIGUSR2)'), key: 'sigusr2' },
]

const renderStatus = (status: string) => {
  switch (status) {
    case 'running':
      return h(NTag, { type: 'success' }, { default: () => $gettext('Running') })
    case 'blocked':
      return h(NTag, { type: 'error' }, { default: () => $gettext('Blocked') })
    case 'sleep':
      return h(NTag, { type: 'warning' }, { default: () => $gettext('Sleeping') })
    case 'stop':
      return h(NTag, { type: 'error' }, { default: () => $gettext('Stopped') })
    case 'idle':
      return h(NTag, { type: 'primary' }, { default: () => $gettext('Idle') })
    case 'zombie':
      return h(NTag, { type: 'error' }, { default: () => $gettext('Zombie') })
    case 'wait':
      return h(NTag, { type: 'warning' }, { default: () => $gettext('Waiting') })
    case 'lock':
      return h(NTag, { type: 'info' }, { default: () => $gettext('Locked') })
    default:
      return h(NTag, { type: 'default' }, { default: () => status })
  }
}

const columns = computed<any[]>(() => [
  {
    title: 'PID',
    key: 'pid',
    width: 160,
    sortOrder: sortOrderOf('pid'),
    sorter: true,
  },
  {
    title: $gettext('Name'),
    key: 'name',
    resizable: true,
    sortOrder: sortOrderOf('name'),
    sorter: true,
    ellipsis: { tooltip: true },
  },
  {
    title: $gettext('Parent PID'),
    key: 'ppid',
    width: 160,
    sortOrder: sortOrderOf('ppid'),
    sorter: true,
  },
  {
    title: $gettext('Threads'),
    key: 'num_threads',
    width: 100,
    sortOrder: sortOrderOf('num_threads'),
    sorter: true,
  },
  {
    title: $gettext('User'),
    key: 'username',
    width: 120,
    ellipsis: { tooltip: true },
  },
  {
    title: $gettext('Status'),
    key: 'status',
    width: 100,
    render(row: any) {
      return renderStatus(row.status)
    },
  },
  {
    title: 'CPU',
    key: 'cpu',
    width: 100,
    sortOrder: sortOrderOf('cpu'),
    sorter: true,
    render(row: any): string {
      return formatPercent(row.cpu) + '%'
    },
  },
  {
    title: $gettext('Memory'),
    key: 'rss',
    width: 140,
    sortOrder: sortOrderOf('rss'),
    sorter: true,
    render(row: any): string {
      return formatBytes(row.rss)
    },
  },
  {
    title: $gettext('Start Time'),
    key: 'start_time',
    width: 240,
    sortOrder: sortOrderOf('start_time'),
    sorter: true,
  },
])

const openDropdownAt = (row: any, e: MouseEvent) => {
  showDropdown.value = false
  nextTick().then(() => {
    showDropdown.value = true
    selectedRow.value = row
    dropdownX.value = e.clientX
    dropdownY.value = e.clientY
  })
}

const rowProps = (row: any) => {
  return {
    style: 'cursor: pointer',
    onClick: (e: MouseEvent) => openDropdownAt(row, e),
    onContextmenu: (e: MouseEvent) => {
      e.preventDefault()
      openDropdownAt(row, e)
    },
    onDblclick: () => {
      handleShowDetail(row.pid)
    },
  }
}

const onCloseDropdown = () => {
  showDropdown.value = false
  selectedRow.value = null
}

const handleDropdownSelect = (key: string) => {
  showDropdown.value = false
  if (!selectedRow.value) return

  const pid = selectedRow.value.pid

  switch (key) {
    case 'detail':
      handleShowDetail(pid)
      break
    case 'sigterm':
      handleSignal(pid, SIGNALS.SIGTERM, 'SIGTERM')
      break
    case 'sigkill':
      handleSignal(pid, SIGNALS.SIGKILL, 'SIGKILL')
      break
    case 'sigstop':
      handleSignal(pid, SIGNALS.SIGSTOP, 'SIGSTOP')
      break
    case 'sigcont':
      handleSignal(pid, SIGNALS.SIGCONT, 'SIGCONT')
      break
    case 'sigint':
      handleSignal(pid, SIGNALS.SIGINT, 'SIGINT')
      break
    case 'sighup':
      handleSignal(pid, SIGNALS.SIGHUP, 'SIGHUP')
      break
    case 'sigusr1':
      handleSignal(pid, SIGNALS.SIGUSR1, 'SIGUSR1')
      break
    case 'sigusr2':
      handleSignal(pid, SIGNALS.SIGUSR2, 'SIGUSR2')
      break
  }
}

const handleSignal = async (pid: number, signal: number, signalName: string) => {
  await confirmAction({
    title: $gettext('Confirm'),
    content: $gettext('Are you sure you want to send %{ signal } to process %{ pid }?', {
      signal: signalName,
      pid: pid.toString(),
    }),
    onConfirm: async () => {
      await process.signal(pid, signal)
      reload()
      window.$message.success(
        $gettext('Signal %{ signal } has been sent to process %{ pid }', {
          signal: signalName,
          pid: pid.toString(),
        }),
      )
    },
  })
}

const handleShowDetail = (pid: number) => {
  detailLoading.value = true
  detailModal.value = true
  useRequest(process.detail(pid))
    .onSuccess(({ data }) => {
      processDetail.value = data
    })
    .onComplete(() => {
      detailLoading.value = false
    })
}

const { loading, data, page, pageSize, reload, pagination } = usePagedTable(
  (page, pageSize) => {
    const params: ProcessListParams = {
      page,
      limit: pageSize,
      ...sortParams.value,
      status: statusFilter.value || undefined,
      keyword: keyword.value || undefined,
    }
    return process.list(params)
  },
  {
    initialPageSize: 50,
    watchingStates: [sortState, statusFilter, keyword],
    pageSizes: [50, 100, 200, 500],
  },
)
</script>

<template>
  <n-flex vertical :size="16">
    <n-flex :size="12">
      <n-input
        v-model:value="keyword"
        :placeholder="$gettext('Search by PID or name')"
        clearable
        class="md:!w-62.5"
      >
        <template #prefix>
          <the-icon :size="16" icon="mdi:magnify" />
        </template>
      </n-input>
      <n-select
        v-model:value="statusFilter"
        :options="statusOptions"
        class="md:!w-37.5"
        @update:value="page = 1"
      />
      <n-button @click="reload" type="primary" ghost>{{ $gettext('Refresh') }}</n-button>
    </n-flex>

    <n-data-table
      striped
      remote
      virtual-scroll
      :scroll-x="1400"
      :loading="loading"
      :columns="columns"
      :data="data"
      :row-key="(row: any) => row.pid"
      :row-props="rowProps"
      max-height="60vh"
      @update:sorter="handleSorterChange"
      v-model:page="page"
      v-model:pageSize="pageSize"
      :pagination="pagination"
    />

    <n-dropdown
      placement="bottom-start"
      trigger="manual"
      :x="dropdownX"
      :y="dropdownY"
      :options="actionOptions"
      :show="showDropdown"
      :on-clickoutside="onCloseDropdown"
      @select="handleDropdownSelect"
    />

    <app-modal v-model:show="detailModal" size="lg" :title="$gettext('Process Details')">
      <n-spin :show="detailLoading">
        <!-- 路径文本须用 w-0 加 min-w-full 才能省略 -->
        <n-descriptions
          v-if="processDetail"
          :column="isMobile ? 1 : 2"
          bordered
          label-placement="left"
        >
          <n-descriptions-item :label="'PID'">
            {{ processDetail.pid }}
          </n-descriptions-item>
          <n-descriptions-item :label="$gettext('Parent PID')">
            {{ processDetail.ppid }}
          </n-descriptions-item>
          <n-descriptions-item :label="$gettext('Name')">
            {{ processDetail.name }}
          </n-descriptions-item>
          <n-descriptions-item :label="$gettext('User')">
            {{ processDetail.username }}
          </n-descriptions-item>
          <n-descriptions-item :label="$gettext('Status')">
            <component :is="() => renderStatus(processDetail.status)" />
          </n-descriptions-item>
          <n-descriptions-item :label="$gettext('Threads')">
            {{ processDetail.num_threads }}
          </n-descriptions-item>
          <n-descriptions-item :label="'CPU'">
            {{ formatPercent(processDetail.cpu) }}%
          </n-descriptions-item>
          <n-descriptions-item :label="$gettext('Memory (RSS)')">
            {{ formatBytes(processDetail.rss) }}
          </n-descriptions-item>
          <n-descriptions-item :label="$gettext('Virtual Memory')">
            {{ formatBytes(processDetail.vms) }}
          </n-descriptions-item>
          <n-descriptions-item :label="$gettext('Swap')">
            {{ formatBytes(processDetail.swap) }}
          </n-descriptions-item>
          <n-descriptions-item :label="$gettext('Disk Read')">
            {{ formatBytes(processDetail.disk_read) }}
          </n-descriptions-item>
          <n-descriptions-item :label="$gettext('Disk Write')">
            {{ formatBytes(processDetail.disk_write) }}
          </n-descriptions-item>
          <n-descriptions-item :label="$gettext('Start Time')" :span="isMobile ? 1 : 2">
            {{ formatDateTime(processDetail.start_time) }}
          </n-descriptions-item>
          <n-descriptions-item :label="$gettext('Executable Path')" :span="isMobile ? 1 : 2">
            <n-ellipsis class="min-w-full w-0">
              {{ processDetail.exe || '-' }}
            </n-ellipsis>
          </n-descriptions-item>
          <n-descriptions-item :label="$gettext('Working Directory')" :span="isMobile ? 1 : 2">
            <n-ellipsis class="min-w-full w-0">
              {{ processDetail.cwd || '-' }}
            </n-ellipsis>
          </n-descriptions-item>
          <n-descriptions-item :label="$gettext('Command Line')" :span="isMobile ? 1 : 2">
            <n-ellipsis :line-clamp="3" class="min-w-full w-0">
              {{ processDetail.cmd_line || '-' }}
            </n-ellipsis>
          </n-descriptions-item>
        </n-descriptions>
        <n-collapse v-if="processDetail" class="mt-4">
          <n-collapse-item
            v-if="processDetail.envs?.length"
            :title="$gettext('Environment Variables')"
            name="env"
          >
            <n-scrollbar style="max-height: 200px">
              <n-log
                :log="
                  processDetail.envs?.length
                    ? processDetail.envs.join('\n')
                    : $gettext('No environment variables')
                "
                word-wrap
              />
            </n-scrollbar>
          </n-collapse-item>
          <n-collapse-item
            v-if="processDetail.open_files?.length"
            :title="$gettext('Open Files')"
            name="files"
          >
            <n-scrollbar style="max-height: 200px">
              <n-log
                :log="
                  processDetail.open_files?.length
                    ? processDetail.open_files.map((f: any) => f.path).join('\n')
                    : $gettext('No open files')
                "
                word-wrap
              />
            </n-scrollbar>
          </n-collapse-item>
          <n-collapse-item
            v-if="processDetail.connections?.length"
            :title="$gettext('Network Connections')"
            name="connections"
          >
            <n-scrollbar style="max-height: 200px">
              <n-log
                :log="
                  processDetail.connections?.length
                    ? processDetail.connections
                        .map(
                          (c: any) =>
                            `${c.localaddr?.ip || '*'}:${c.localaddr?.port || '*'} -> ${c.remoteaddr?.ip || '*'}:${c.remoteaddr?.port || '*'} (${c.status || 'UNKNOWN'})`,
                        )
                        .join('\n')
                    : $gettext('No network connections')
                "
                word-wrap
              />
            </n-scrollbar>
          </n-collapse-item>
        </n-collapse>
      </n-spin>
    </app-modal>
  </n-flex>
</template>
