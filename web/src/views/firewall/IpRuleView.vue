<script setup lang="ts">
import { NDataTable, NTag } from 'naive-ui'
import { useGettext } from 'vue3-gettext'

import firewall from '@/api/panel/firewall'
import CreateIpModal from '@/views/firewall/CreateIpModal.vue'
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
  familyColumn,
  directionColumn,
  actionColumn,
} = useRuleTable((page, pageSize) => firewall.ipRules(page, pageSize), firewall.deleteIpRule)

const columns: any = [
  { type: 'selection', fixed: 'left' },
  protocolColumn,
  familyColumn,
  {
    title: $gettext('Strategy'),
    key: 'strategy',
    width: 150,
    render(row: any): any {
      return h(
        NTag,
        {
          type:
            row.strategy === 'accept'
              ? 'success'
              : row.strategy === 'drop'
                ? 'warning'
                : row.strategy === 'reject'
                  ? 'error'
                  : 'default',
        },
        {
          default: () => {
            switch (row.strategy) {
              case 'accept':
                return $gettext('Accept')
              case 'drop':
                return $gettext('Drop')
              case 'reject':
                return $gettext('Reject')
              case 'mark':
                return $gettext('Mark')
              default:
                return $gettext('Unknown')
            }
          },
        },
      )
    },
  },
  directionColumn,
  {
    title: $gettext('IP Address'),
    key: 'address',
    minWidth: 200,
    render(row: any): any {
      return h(NTag, null, {
        default: () => {
          return row.address
        },
      })
    },
  },
  actionColumn,
]
</script>

<template>
  <n-flex vertical :size="20">
    <n-flex items-center>
      <n-button type="primary" @click="createModalShow = true">
        {{ $gettext('Create Rule') }}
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
      :scroll-x="1100"
      :loading="loading"
      :columns="columns"
      :data="data"
      :row-key="rowKey"
      :pagination="pagination"
    />
  </n-flex>
  <create-ip-modal v-model:show="createModalShow" @created="refresh" />
</template>
