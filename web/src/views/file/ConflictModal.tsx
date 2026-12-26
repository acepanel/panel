import { Flex, Input, Radio, Typography } from 'antd'
import { useState } from 'react'

import AppModal from '@/components/system/AppModal'
import DataTable from '@/components/system/DataTable'
import ModalFooter from '@/components/system/ModalFooter'
import type { ConflictAction, ConflictItem } from '@/stores'
import { message } from '@/utils/feedback'
import { dirname, joinPath } from '@/utils/file'
import { $gettext } from '@/utils/gettext'

interface ConflictModalProps {
  /** 非空时打开 */
  items: ConflictItem[]
  /** 每项选定的处理方式，取消时为 null */
  onResolve: (resolved: ConflictItem[] | null) => void
}

/** 逐项选择同名文件的处理方式：跳过、重命名或覆盖 */
export default function ConflictModal({ items, onResolve }: ConflictModalProps) {
  return (
    <AppModal
      open={items.length > 0}
      onOpenChange={() => onResolve(null)}
      title={$gettext('Files already exist')}
      closable={false}
      keyboard={false}
    >
      {/* 两组冲突接连出现时不沿用上一组的选择 */}
      <ConflictForm key={items[0]?.id} items={items} onResolve={onResolve} />
    </AppModal>
  )
}

const isValidName = (name: string) => !!name && !/[/\\]/.test(name) && name !== '.' && name !== '..'

const actionOptions = (): { label: string; value: ConflictAction }[] => [
  { label: $gettext('Skip'), value: 'skip' },
  { label: $gettext('Rename'), value: 'rename' },
  { label: $gettext('Overwrite'), value: 'overwrite' },
]

function ConflictForm({ items: initial, onResolve }: ConflictModalProps) {
  const [items, setItems] = useState(initial)

  const update = (id: string, patch: Partial<ConflictItem>) =>
    setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)))

  const handleConfirm = () => {
    const resolved = items.map((item) => ({ ...item, newName: item.newName.trim() }))
    const renamed = resolved.filter((item) => item.action === 'rename')

    for (const { name, newName } of renamed) {
      if (!newName) {
        message.error($gettext('New name for "%{name}" cannot be empty', { name }))
        return
      }
      if (!isValidName(newName)) {
        message.error($gettext('Invalid new name "%{name}"', { name: newName }))
        return
      }
    }

    // 不同目录下可以同名
    const seen = new Set<string>()
    for (const { target: occupied, newName } of renamed) {
      const target = joinPath(dirname(occupied), newName)
      if (seen.has(target)) {
        message.error($gettext('Duplicate new name "%{name}"', { name: newName }))
        return
      }
      seen.add(target)
    }

    onResolve(resolved)
  }

  return (
    <Flex vertical gap="medium">
      <Typography.Text type="secondary">
        {$gettext(
          'The following files already exist in the target directory. Choose an action for each.',
        )}
      </Typography.Text>
      {items.length > 1 && (
        <Flex wrap align="center" justify="end" gap="small">
          {$gettext('Apply to all:')}
          <Radio.Group
            size="small"
            optionType="button"
            options={actionOptions()}
            // 各项不一致时不选中
            value={items.every(({ action }) => action === items[0]!.action) && items[0]!.action}
            onChange={(e) =>
              setItems((prev) => prev.map((item) => ({ ...item, action: e.target.value })))
            }
          />
        </Flex>
      )}
      <DataTable
        virtual
        rowKey="id"
        size="small"
        showHeader={false}
        scroll={{ y: '50vh' }}
        dataSource={items}
        columns={[
          {
            key: 'name',
            minWidth: 240,
            render: (_, item) => (
              <ConflictRow item={item} onChange={(next) => update(item.id, next)} />
            ),
          },
        ]}
      />
      <ModalFooter
        okText={$gettext('Continue')}
        onOk={handleConfirm}
        onCancel={() => onResolve(null)}
      />
    </Flex>
  )
}

interface ConflictRowProps {
  item: ConflictItem
  onChange: (patch: Partial<ConflictItem>) => void
}

function ConflictRow({ item, onChange }: ConflictRowProps) {
  return (
    <Flex wrap align="center" justify="space-between" gap="small">
      {/* 窄屏时单选组整体换行，避免挤压文件名 */}
      <Flex vertical gap="small" className="min-w-0 flex-[1_1_15rem]">
        <span className="break-all">{item.name}</span>
        {item.action === 'rename' && (
          <Input
            size="small"
            prefix="→"
            status={isValidName(item.newName.trim()) ? '' : 'error'}
            value={item.newName}
            placeholder={$gettext('New file name')}
            onChange={(e) => onChange({ newName: e.target.value })}
          />
        )}
      </Flex>
      <Radio.Group
        size="small"
        optionType="button"
        options={actionOptions()}
        value={item.action}
        onChange={(e) => onChange({ action: e.target.value })}
      />
    </Flex>
  )
}
