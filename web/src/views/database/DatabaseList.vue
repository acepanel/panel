<script setup lang="ts">
import { NButton, NFlex, NInput, NTag } from 'naive-ui'
import { useGettext } from 'vue3-gettext'

import database from '@/api/panel/database'
import AppButton from '@/components/system/AppButton.vue'
import { useBus } from '@/components/system/composables/useBus'
import { useConfirm } from '@/components/system/composables/useConfirm'
import { usePagedTable } from '@/components/system/composables/usePagedTable'
import { databaseFeatures } from '@/utils/database'

const props = defineProps<{
  type: string
  keyword: string
}>()

const { $gettext } = useGettext()
const { confirmDelete } = useConfirm()

const features = computed(() => databaseFeatures(props.type))

const columns: any = computed(() => {
  const cols: any[] = [
    {
      title: $gettext('Database Name'),
      key: 'name',
      minWidth: 100,
      resizable: true,
      ellipsis: { tooltip: true },
    },
    {
      title: $gettext('Server'),
      key: 'server',
      width: 150,
    },
  ]

  if (features.value.access === 'owner') {
    cols.push({
      title: $gettext('Owner'),
      key: 'owner',
      width: 150,
      ellipsis: { tooltip: true },
    })
  }

  if (features.value.encoding) {
    cols.push({
      title: $gettext('Encoding'),
      key: 'encoding',
      width: 150,
      render(row: any) {
        return h(NTag, null, {
          default: () => row.encoding,
        })
      },
    })
  }

  if (features.value.comment) {
    cols.push({
      title: $gettext('Comment'),
      key: 'comment',
      minWidth: 250,
      resizable: true,
      render(row: any) {
        const busy = saving.has(`${row.server_id}:${row.name}`)
        return h(NInput, {
          size: 'small',
          class: 'w-full',
          value: row.comment,
          disabled: busy,
          loading: busy || undefined,
          onBlur: () => handleComment(row),
          onUpdateValue(v: string) {
            row.comment = v
          },
        })
      },
    })
  }

  cols.push({
    title: $gettext('Actions'),
    key: 'actions',
    width: features.value.access === 'owner' ? 240 : 200,
    hideInExcel: true,
    render(row: any) {
      return h(NFlex, { size: 'small', align: 'center' }, () => [
        features.value.access === 'owner' &&
          h(
            NButton,
            {
              size: 'small',
              type: 'primary',
              onClick: () => openOwner(row),
            },
            { default: () => $gettext('Change Owner') },
          ),
        h(
          AppButton,
          {
            size: 'small',
            type: 'error',
            onClick: async () => {
              const ok = await confirmDelete({
                content: $gettext('Are you sure you want to delete this database?'),
                countdown: 5,
              })
              if (ok) await handleDelete(row.server_id, row.name)
            },
          },
          { default: () => $gettext('Delete') },
        ),
      ])
    },
  })

  return cols
})

// 没读出来的服务器，列表里缺了它们的库
const failed = ref<any[]>([])

const { loading, data, page, pageSize, refresh, pagination } = usePagedTable(
  (page, pageSize) => database.list(page, pageSize, props.type, props.keyword),
  {
    watchingStates: [() => props.keyword],
    debounce: [300],
    data: (res: any) => {
      failed.value = res.failed ?? []
      return res.items
    },
  },
)

const handleDelete = async (serverID: number, name: string) => {
  await database.delete(serverID, name)
  refresh()
  window.$message.success($gettext('Deleted successfully'))
}

const saving = reactive(new Set<string>())

const handleComment = async (row: any) => {
  const key = `${row.server_id}:${row.name}`
  if (saving.has(key)) return
  saving.add(key)
  try {
    await database.comment(row.server_id, row.name, row.comment)
    window.$message.success($gettext('Modified successfully'))
  } finally {
    saving.delete(key)
  }
}

// 改属主弹窗
const ownerModalShow = ref(false)
const ownerModel = ref({ server_id: 0, name: '', owner: '' })

const openOwner = (row: any) => {
  ownerModel.value = { server_id: row.server_id, name: row.name, owner: row.owner }
  ownerModalShow.value = true
}

const handleOwner = async () => {
  const { server_id, name, owner } = ownerModel.value
  try {
    await database.owner(server_id, name, owner)
  } finally {
    refresh()
  }
  ownerModalShow.value = false
  window.$message.success($gettext('Modified successfully'))
}

useBus('database:refresh', refresh)
</script>

<template>
  <n-alert v-if="failed.length" type="warning">
    <n-flex vertical :size="4">
      <span v-for="item in failed" :key="item.server_id">
        {{
          $gettext('Databases on server %{ server } could not be read: %{ error }', {
            server: item.server,
            error: item.error,
          })
        }}
      </span>
    </n-flex>
  </n-alert>
  <n-data-table
    striped
    remote
    :scroll-x="1000"
    :loading="loading"
    :columns="columns"
    :data="data"
    :row-key="(row: any) => `${row.server_id}:${row.name}`"
    v-model:page="page"
    v-model:pageSize="pageSize"
    :pagination="pagination"
  />
  <app-modal size="sm" v-model:show="ownerModalShow" :title="$gettext('Change Owner')">
    <n-flex vertical>
      <n-alert type="warning">
        {{
          $gettext(
            'Only the owner of the database itself is changed. Tables already in it still belong to their previous owners, and the new owner cannot read them by default.',
          )
        }}
      </n-alert>
      <n-form>
        <n-form-item :label="$gettext('Database Name')">
          <n-input :value="ownerModel.name" disabled />
        </n-form-item>
        <n-form-item :label="$gettext('Owner')">
          <n-input
            v-model:value="ownerModel.owner"
            @keydown.enter.prevent
            :placeholder="$gettext('Enter username')"
          />
        </n-form-item>
      </n-form>
      <app-button type="info" block @click="handleOwner">
        {{ $gettext('Submit') }}
      </app-button>
    </n-flex>
  </app-modal>
</template>

<style scoped lang="scss"></style>
