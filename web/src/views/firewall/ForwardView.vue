<script setup lang="ts">
import { NDataTable, NTag } from 'naive-ui'
import { useGettext } from 'vue3-gettext'

import firewall from '@/api/panel/firewall'
import CreateForwardModal from '@/views/firewall/CreateForwardModal.vue'
import { useRuleTable } from '@/views/firewall/shared'

const { $gettext } = useGettext()
const createModalShow = ref(false)

const {
  loading,
  data,
  page,
  pageSize,
  refresh,
  pagination,
  selectedRowKeys,
  rowKey,
  batchDelete,
  protocolColumn,
  actionColumn,
} = useRuleTable((page, pageSize) => firewall.forwards(page, pageSize), firewall.deleteForward)

const columns: any = [
  { type: 'selection', fixed: 'left' },
  protocolColumn,
  {
    title: $gettext('Port'),
    key: 'port',
    width: 150,
    render(row: any): any {
      return h(NTag, null, {
        default: () => {
          return row.port
        },
      })
    },
  },
  {
    title: $gettext('Target IP'),
    key: 'target_ip',
    minWidth: 200,
    render(row: any): any {
      return h(
        NTag,
        {
          type: 'info',
        },
        {
          default: () => {
            return row.target_ip
          },
        },
      )
    },
  },
  {
    title: $gettext('Target Port'),
    key: 'target_port',
    width: 150,
    render(row: any): any {
      return h(
        NTag,
        {
          type: 'info',
        },
        {
          default: () => {
            return row.target_port
          },
        },
      )
    },
  },
  actionColumn,
]
</script>

<template>
  <n-flex vertical :size="20">
    <n-flex items-center>
      <n-button type="primary" @click="createModalShow = true">
        {{ $gettext('Create Forwarding') }}
      </n-button>
      <ConfirmDialog
        type="danger"
        :content="$gettext('Are you sure you want to delete the selected rules?')"
        @confirm="batchDelete"
      >
        <template #trigger>
          <app-button type="error" ghost>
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
      :scroll-x="1000"
      :loading="loading"
      :columns="columns"
      :data="data"
      :row-key="rowKey"
      :pagination="pagination"
    />
  </n-flex>
  <create-forward-modal v-model:show="createModalShow" @created="refresh" />
</template>

<style scoped lang="scss"></style>
