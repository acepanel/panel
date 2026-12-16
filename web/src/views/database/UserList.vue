<script setup lang="ts">
import copy2clipboard from '@vavt/copy2clipboard'
import { NButton, NFlex, NInput, NInputGroup, NPopover, NTag, NTooltip } from 'naive-ui'
import { useGettext } from 'vue3-gettext'

import database from '@/api/panel/database'
import AppButton from '@/components/system/AppButton.vue'
import { useBus } from '@/components/system/composables/useBus'
import { useConfirm } from '@/components/system/composables/useConfirm'
import { usePagedTable } from '@/components/system/composables/usePagedTable'
import { formatDateTime } from '@/utils'
import { databaseFeatures } from '@/utils/database'
import UpdateUserModal from '@/views/database/UpdateUserModal.vue'

const { $gettext } = useGettext()
const { confirmDelete } = useConfirm()
const updateModal = ref(false)
const updateID = ref(0)

const columns: any = [
  {
    title: $gettext('Username'),
    key: 'username',
    minWidth: 100,
    resizable: true,
    ellipsis: { tooltip: true },
    render(row: any) {
      return row.username || $gettext('None')
    },
  },
  {
    title: $gettext('Password'),
    key: 'password',
    width: 250,
    render(row: any) {
      return h(NInputGroup, null, {
        default: () => [
          h(NInput, {
            value: row.password,
            type: 'password',
            showPasswordOn: 'click',
            readonly: true,
            placeholder: $gettext('Not saved'),
          }),
          h(
            NButton,
            {
              type: 'primary',
              ghost: true,
              disabled: !row.password,
              onClick: () => {
                copy2clipboard(row.password).then(() => {
                  window.$message.success($gettext('Copied successfully'))
                })
              },
            },
            { default: () => $gettext('Copy') },
          ),
        ],
      })
    },
  },
  {
    title: $gettext('Host'),
    key: 'host',
    width: 150,
    render(row: any) {
      if (!databaseFeatures(row.server.type).host) return '-'
      return h(NTag, null, {
        default: () => row.host || $gettext('None'),
      })
    },
  },
  {
    title: $gettext('Server'),
    key: 'server',
    width: 150,
    render(row: any) {
      return row.server.name
    },
  },
  {
    title: $gettext('Privileges'),
    key: 'privileges',
    width: 200,
    render(row: any) {
      if (row.error) {
        return h(NTooltip, null, {
          trigger: () => h(NTag, { type: 'warning' }, { default: () => $gettext('Read failed') }),
          default: () => row.error,
        })
      }
      if (row.missing) {
        return h(NTooltip, null, {
          trigger: () => h(NTag, { type: 'error' }, { default: () => $gettext('Not found') }),
          default: () => $gettext('This account no longer exists in the database'),
        })
      }
      return h(NFlex, null, {
        default: () => [
          ...row.privileges.map((name: string) => h(NTag, null, { default: () => name })),
          ...row.owned.map((name: string) =>
            h(NTag, { type: 'info' }, { default: () => $gettext('Owner') + ': ' + name }),
          ),
          row.others.length > 0 &&
            h(
              NPopover,
              {
                trigger: 'hover',
                scrollable: true,
                style: 'max-height: 280px; max-width: min(480px, calc(100vw - 24px))',
              },
              {
                trigger: () =>
                  h(NTag, { class: 'cursor-default' }, { default: () => `+${row.others.length}` }),
                header: () =>
                  h('div', { class: 'flex flex-col gap-1' }, [
                    h('span', $gettext('Others')),
                    h(
                      'span',
                      { class: 'text-12px text-text-tertiary' },
                      $gettext('Shown as reported by the database and not managed by the panel'),
                    ),
                  ]),
                default: () =>
                  h(
                    'div',
                    { class: 'flex flex-col gap-1' },
                    row.others.map((line: string) => h('span', { class: 'text-13px' }, line)),
                  ),
              },
            ),
        ],
      })
    },
  },
  {
    title: $gettext('Comment'),
    key: 'remark',
    minWidth: 250,
    resizable: true,
    render(row: any) {
      return h(NInput, {
        size: 'small',
        class: 'w-full',
        value: row.remark,
        disabled: saving.has(row.id),
        loading: saving.has(row.id) || undefined,
        onBlur: () => handleRemark(row),
        onUpdateValue(v) {
          row.remark = v
        },
      })
    },
  },
  {
    title: $gettext('Update Date'),
    key: 'updated_at',
    width: 200,
    ellipsis: { tooltip: true },
    render(row: any) {
      return formatDateTime(row.updated_at)
    },
  },
  {
    title: $gettext('Actions'),
    key: 'actions',
    width: 200,
    hideInExcel: true,
    render(row: any) {
      return h(NFlex, { size: 'small', align: 'center' }, () => [
        h(
          NButton,
          {
            size: 'small',
            type: 'primary',
            // 引擎中已不存在的账号只能删除记录
            disabled: row.missing,
            onClick: () => {
              updateID.value = row.id
              updateModal.value = true
            },
          },
          { default: () => $gettext('Modify') },
        ),
        h(
          AppButton,
          {
            size: 'small',
            type: 'error',
            onClick: async () => {
              const ok = await confirmDelete({
                content: $gettext('Are you sure you want to delete the user?'),
                countdown: 5,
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
  database.userList(page, pageSize),
)

const handleDelete = async (id: number) => {
  await database.userDelete(id)
  refresh()
  window.$message.success($gettext('Deleted successfully'))
}

const saving = reactive(new Set<number>())

const handleRemark = async (row: any) => {
  if (saving.has(row.id)) return
  saving.add(row.id)
  try {
    await database.userRemark(row.id, row.remark)
    window.$message.success($gettext('Modified successfully'))
  } finally {
    saving.delete(row.id)
  }
}

useBus('database-user:refresh', refresh)
</script>

<template>
  <n-data-table
    striped
    remote
    :scroll-x="1800"
    :loading="loading"
    :columns="columns"
    :data="data"
    :row-key="(row: any) => row.id"
    v-model:page="page"
    v-model:pageSize="pageSize"
    :pagination="pagination"
  />
  <update-user-modal v-model:show="updateModal" v-model:id="updateID" />
</template>

<style scoped lang="scss"></style>
