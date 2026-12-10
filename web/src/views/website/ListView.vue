<script lang="ts" setup>
import copy2clipboard from '@vavt/copy2clipboard'
import {
  NButton,
  NCheckbox,
  NDataTable,
  NDatePicker,
  NFlex,
  NInput,
  NPopover,
  NSwitch,
  NTag,
} from 'naive-ui'
import { useGettext } from 'vue3-gettext'

import website from '@/api/panel/website'
import TheIcon from '@/components/custom/TheIcon.vue'
import AppButton from '@/components/system/AppButton.vue'
import { useBus } from '@/components/system/composables/useBus'
import { usePagedTable } from '@/components/system/composables/usePagedTable'
import ConfirmDialog from '@/components/system/ConfirmDialog.vue'
import { useFileStore } from '@/stores'
import { isNullOrUndef, wrapIPv6 } from '@/utils'

const type = defineModel<string>('type', { type: String, required: true }) // 网站类型
const createModal = defineModel<boolean>('createModal', { type: Boolean, required: true }) // 创建网站
const bulkCreateModal = defineModel<boolean>('bulkCreateModal', { type: Boolean, required: true }) // 批量创建网站
const editModal = defineModel<boolean>('editModal', { type: Boolean, required: true }) // 编辑网站
const editId = defineModel<number>('editId', { type: Number, required: true }) // 编辑网站ID

const fileStore = useFileStore()
const { $gettext } = useGettext()
const router = useRouter()
const selectedRowKeys = ref<any>([])
const keyword = ref('')

const columns: any = [
  { type: 'selection', fixed: 'left' },
  {
    title: $gettext('Website Name'),
    key: 'name',
    width: 200,
    resizable: true,
    ellipsis: { tooltip: true },
    render(row: any) {
      const elements = [
        h(
          'span',
          {
            class: 'cursor-pointer hover:text-brand transition-colors',
            title: $gettext('Click to edit'),
            onClick: () => handleEdit(row),
          },
          row.name,
        ),
      ]
      if (row.domains && row.domains.length > 0) {
        elements.push(
          h(
            NPopover,
            { trigger: 'hover', placement: 'right' },
            {
              trigger: () =>
                h(
                  'span',
                  {
                    class: 'cursor-pointer hover:opacity-60 inline-flex',
                    onDblclick: () => {
                      const protocol = row.ssl ? 'https' : 'http'
                      window.open(`${protocol}://${wrapIPv6(row.domains[0])}`, '_blank')
                    },
                  },
                  [h(TheIcon, { icon: 'mdi:link-variant', size: 16 })],
                ),
              default: () =>
                h(
                  NFlex,
                  { vertical: true, size: 'small' },
                  {
                    default: () =>
                      row.domains.map((domain: string) => {
                        const protocol = row.ssl ? 'https' : 'http'
                        const url = `${protocol}://${wrapIPv6(domain)}`
                        return h(
                          NFlex,
                          { align: 'center', size: 'small' },
                          {
                            default: () => [
                              h(
                                'a',
                                {
                                  href: url,
                                  target: '_blank',
                                  class: 'hover:underline',
                                },
                                url,
                              ),
                              h(
                                'span',
                                {
                                  class: 'cursor-pointer hover:opacity-60 ml-1 inline-flex',
                                  onClick: () => {
                                    copy2clipboard(url).then(() => {
                                      window.$message.success($gettext('Copied'))
                                    })
                                  },
                                },
                                [h(TheIcon, { icon: 'mdi:content-copy', size: 14 })],
                              ),
                            ],
                          },
                        )
                      }),
                  },
                ),
            },
          ),
        )
      }
      return h(NFlex, { align: 'center', wrap: false }, { default: () => elements })
    },
  },
  {
    title: $gettext('Website Type'),
    key: 'type',
    width: 150,
    resizable: true,
    render(row: any) {
      const typeMap: any = {
        proxy: { label: $gettext('Reverse Proxy'), type: 'warning' },
        php: {
          label:
            row.php > 0
              ? $gettext('PHP %{ version }', { version: (row.php / 10).toFixed(1) })
              : $gettext('PHP'),
          type: 'info',
        },
        static: { label: $gettext('Pure Static'), type: 'success' },
      }
      const config = typeMap[row.type] || { label: row.type, type: 'default' }
      return h(NTag, { type: config.type }, { default: () => config.label })
    },
  },
  {
    title: $gettext('Running'),
    key: 'status',
    width: 150,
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
    title: $gettext('Directory'),
    key: 'path',
    minWidth: 200,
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
    title: 'HTTPS',
    key: 'ssl',
    width: 150,
    render(row: any) {
      return h(NSwitch, {
        size: 'small',
        rubberBand: false,
        value: row.ssl,
        onClick: () => handleEdit(row),
      })
    },
  },
  {
    title: $gettext('Certificate expiration'),
    key: 'cert_expire',
    width: 200,
    render(row: any) {
      return h(
        NTag,
        {
          type: row.cert_expire == 0 ? 'default' : row.cert_expire > 0 ? 'success' : 'error',
          class: 'cursor-pointer hover:opacity-60',
          onClick: () => handleEdit(row),
        },
        {
          default: () => {
            if (row.cert_expire == 0) {
              return $gettext('Not configured')
            }
            if (row.cert_expire < 0) {
              return $gettext('Expired %{ days } days ago', {
                days: Math.abs(row.cert_expire),
              })
            }
            if (row.cert_expire > 0) {
              return $gettext('Expires in %{ days } days', {
                days: row.cert_expire,
              })
            }
          },
        },
      )
    },
  },
  {
    title: $gettext('Expiration'),
    key: 'expire_at',
    width: 220,
    render(row: any) {
      return h(NDatePicker, {
        type: 'datetime',
        size: 'small',
        clearable: true,
        disabled: saving.has(`${row.id}:expire_at`),
        value: row.expire_at ? new Date(row.expire_at).getTime() : null,
        onUpdateValue: (v: number | null) => {
          handleExpireAt(row, v)
        },
      })
    },
  },
  {
    title: $gettext('Remark'),
    key: 'remark',
    minWidth: 200,
    resizable: true,
    render(row: any) {
      return h(NInput, {
        size: 'small',
        class: 'w-full',
        value: row.remark,
        disabled: saving.has(`${row.id}:remark`),
        loading: saving.has(`${row.id}:remark`) || undefined,
        onBlur: () => handleRemark(row),
        onUpdateValue(v) {
          row.remark = v
        },
      })
    },
  },
  {
    title: $gettext('Actions'),
    key: 'actions',
    width: 220,
    hideInExcel: true,
    render(row: any) {
      return h(NFlex, { size: 'small', align: 'center' }, () => [
        h(
          NButton,
          {
            size: 'small',
            type: 'primary',
            onClick: () => handleEdit(row),
          },
          { default: () => $gettext('Edit') },
        ),
        h(
          ConfirmDialog,
          {
            type: 'delete',
            countdown: 5,
            // 删除选项整表共用，每次打开都恢复默认，免得带上一次的勾选
            'onUpdate:show': (show: boolean) => {
              if (show) deleteModel.value = { path: true, db: false }
            },
            onConfirm: () => handleDelete(row.id),
          },
          {
            default: () =>
              h(
                NFlex,
                { vertical: true },
                {
                  default: () => [
                    h(
                      'strong',
                      {},
                      {
                        default: () =>
                          $gettext('Are you sure you want to delete website %{ name }?', {
                            name: row.name,
                          }),
                      },
                    ),
                    h(
                      NCheckbox,
                      {
                        checked: deleteModel.value.path,
                        onUpdateChecked: (v) => (deleteModel.value.path = v),
                      },
                      { default: () => $gettext('Delete website directory') },
                    ),
                    h(
                      NCheckbox,
                      {
                        checked: deleteModel.value.db,
                        onUpdateChecked: (v) => (deleteModel.value.db = v),
                      },
                      { default: () => $gettext('Delete local database with the same name') },
                    ),
                  ],
                },
              ),
            trigger: () =>
              h(AppButton, { size: 'small', type: 'error' }, { default: () => $gettext('Delete') }),
          },
        ),
      ])
    },
  },
]

const deleteModel = ref({
  path: true,
  db: false,
})

const { loading, data, page, pageSize, refresh, pagination } = usePagedTable(
  (page, pageSize) => website.list(type.value, page, pageSize, keyword.value),
  {
    watchingStates: [type, keyword],
    debounce: [0, 300],
  },
)

// 修改运行状态
const switching = reactive(new Set<number>())

const handleStatusChange = (row: any) => {
  if (isNullOrUndef(row.id)) return

  switching.add(row.id)
  useRequest(website.status(row.id, !row.status))
    .onSuccess(() => {
      row.status = !row.status
      if (row.status) {
        window.$message.success($gettext('Started successfully'))
      } else {
        window.$message.success($gettext('Stopped successfully'))
      }
    })
    .onComplete(() => switching.delete(row.id))
}

// 行内保存中的单元格，键为 `id:列名`
const saving = reactive(new Set<string>())

// 修改到期时间
const handleExpireAt = async (row: any, timestamp: number | null) => {
  if (isNullOrUndef(row.id)) return
  const key = `${row.id}:expire_at`
  if (saving.has(key)) return

  const expireAt = timestamp
    ? new Date(timestamp)
        .toLocaleString('sv-SE', {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        })
        .replace('T', ' ')
    : ''
  saving.add(key)
  try {
    await website.updateExpireAt(row.id, expireAt)
    row.expire_at = timestamp ? new Date(timestamp).toISOString() : null
    window.$message.success($gettext('Modified successfully'))
  } finally {
    saving.delete(key)
  }
}

const handleRemark = async (row: any) => {
  const key = `${row.id}:remark`
  if (saving.has(key)) return
  saving.add(key)
  try {
    await website.updateRemark(row.id, row.remark)
    window.$message.success($gettext('Modified successfully'))
  } finally {
    saving.delete(key)
  }
}

const handleEdit = (row: any) => {
  editId.value = row.id
  editModal.value = true
}

const handleDelete = async (id: number) => {
  await website.delete(id, deleteModel.value.path, deleteModel.value.db)
  refresh()
  window.$message.success($gettext('Deleted successfully'))
}

const bulkDelete = async () => {
  const promises = selectedRowKeys.value.map((id: any) => website.delete(id, true, false))
  await Promise.all(promises)

  selectedRowKeys.value = []
  refresh()
  window.$message.success($gettext('Deleted successfully'))
}

useBus('website:refresh', refresh)
</script>

<template>
  <n-flex vertical>
    <n-flex justify="space-between">
      <n-flex>
        <n-button type="primary" @click="createModal = true">
          {{ $gettext('Create Website') }}
        </n-button>
        <n-button type="primary" @click="bulkCreateModal = true">
          {{ $gettext('Bulk Create Website') }}
        </n-button>
        <ConfirmDialog
          type="delete"
          :countdown="5"
          :content="
            $gettext(
              'This will delete the website directory but not the database with the same name. Are you sure you want to delete the selected websites?',
            )
          "
          @confirm="bulkDelete"
        >
          <template #trigger>
            <app-button type="error" :disabled="selectedRowKeys.length === 0" ghost>
              {{ $gettext('Delete') }}
            </app-button>
          </template>
        </ConfirmDialog>
      </n-flex>
      <n-input
        v-model:value="keyword"
        :placeholder="$gettext('Search')"
        clearable
        class="md:!w-60"
      />
    </n-flex>
    <n-data-table
      striped
      remote
      :loading="loading"
      :scroll-x="1800"
      :columns="columns"
      :data="data"
      :row-key="(row: any) => row.id"
      v-model:checked-row-keys="selectedRowKeys"
      v-model:page="page"
      v-model:pageSize="pageSize"
      :pagination="pagination"
    />
  </n-flex>
</template>
