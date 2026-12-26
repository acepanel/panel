import { Badge, Button, Checkbox, Flex, Input, Typography } from 'antd'
import { useState } from 'react'

import type { MigrationRequest, MigrationResource } from '@/api/panel/toolbox-migration'
import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import RefreshButton from '@/components/system/RefreshButton'
import StickyBar from '@/components/system/StickyBar'
import TableToolbar from '@/components/system/TableToolbar'
import { useAsyncPending } from '@/hooks/useAsyncPending'
import { usePageSize } from '@/hooks/usePageSize'
import { useResponsive } from '@/hooks/useResponsive'
import { useTablePagination } from '@/hooks/useTablePagination'
import { message } from '@/utils/feedback'
import { formatBytes } from '@/utils/file'
import { $gettext } from '@/utils/gettext'

import Notes from './Notes'
import {
  loadItems,
  movableKeys,
  typeLabels,
  withDependencies,
  type Plan,
  type Target,
} from './resources'

interface ResourceStepProps {
  plan: Plan
  onPlanChange: (patch: Partial<Plan>) => void
  onBack: () => void
  onStart: (request: MigrationRequest) => Promise<void>
}

export default function ResourceStep({ plan, onPlanChange, onBack, onStart }: ResourceStepProps) {
  const { source, items, selected, targets, skip_blocked, stop_source } = plan
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = usePageSize('toolbox/migration')
  const [loading, run] = useAsyncPending()
  const { isMobile } = useResponsive()

  const pagination = useTablePagination({
    page,
    pageSize,
    total: items.length,
    onChange: (nextPage, nextPageSize) => {
      setPage(nextPage)
      setPageSize(nextPageSize)
    },
  })

  const movable = new Set(movableKeys(items))
  const selectable = skip_blocked ? items.map(({ key }) => key) : [...movable]
  const allSelected = selectable.length > 0 && selectable.every((key) => selected.includes(key))

  // 没勾选且依赖可用时不提示，勾选时会自动带上
  const blockedOf = ({ key, blockers, depends_on }: MigrationResource) => [
    ...(blockers ?? []),
    ...(selected.includes(key) || !movable.has(key) ? (depends_on ?? []) : [])
      .filter((dependency) => !selected.includes(dependency))
      .map(() => $gettext('a required dependency was not selected')),
  ]

  const hasBlocked =
    !skip_blocked && items.some((item) => selected.includes(item.key) && blockedOf(item).length > 0)

  const patchTarget = (key: string, patch: Target) =>
    onPlanChange({ targets: { ...targets, [key]: { ...targets[key], ...patch } } })

  // 新勾选的带上依赖，之后可单独取消
  const handleSelect = (keys: string[]) => {
    const added = keys.filter((key) => !selected.includes(key))
    const dependencies = added.flatMap((key) => withDependencies(items, key))
    onPlanChange({ selected: [...new Set([...keys, ...dependencies])] })
  }

  const handleSkipBlocked = (checked: boolean) =>
    onPlanChange({
      skip_blocked: checked,
      // 不再跳过时，受阻的项不能勾选
      selected: checked ? selected : selected.filter((key) => movable.has(key)),
    })

  // 保留取消过的勾选，解除受阻的项自动勾上
  const handleRefresh = async () => {
    const next = await loadItems()
    const excluded = [...movable].filter((key) => !selected.includes(key))
    onPlanChange({
      items: next,
      selected: movableKeys(next).filter((key) => !excluded.includes(key)),
    })
  }

  const handleStart = () =>
    onStart({
      items: items
        .filter(({ key }) => selected.includes(key))
        .map(({ key, target_path }) => ({
          key,
          target_path: targets[key]?.path ?? target_path,
          target_user: targets[key]?.user,
        })),
      skip_blocked,
      stop_source,
    })

  const handleInvalid = () => {
    if (selected.length === 0) {
      message.warning($gettext('Please select at least one resource to migrate.'))
    } else if (hasBlocked) {
      message.error(
        $gettext(
          'The selection contains blocked resources. Resolve them or enable skipping first.',
        ),
      )
    }
  }

  const columns: (DataTableColumn<MigrationResource> | false)[] = [
    {
      title: $gettext('Name'),
      key: 'name',
      minWidth: 140,
      render: (_, row) => (
        <Flex vertical>
          {row.name}
          {row.subtype && (
            <Typography.Text type="secondary" className="text-xs">
              {row.subtype}
            </Typography.Text>
          )}
          {isMobile && <Notes errors={blockedOf(row)} warnings={row.warnings ?? []} />}
        </Flex>
      ),
    },
    {
      title: $gettext('Type'),
      key: 'type',
      width: 115,
      render: (_, row) => typeLabels()[row.type] ?? row.type,
    },
    {
      title: $gettext('Status'),
      key: 'status',
      width: 100,
      render: (_, row) =>
        row.status === 'running' ? (
          <Badge status="success" text={$gettext('Running')} />
        ) : (
          <Badge status="default" text={$gettext('Stopped')} />
        ),
    },
    {
      title: $gettext('Size'),
      key: 'size',
      width: 100,
      align: 'end',
      render: (_, row) => (row.size > 0 ? formatBytes(row.size) : '-'),
    },
    {
      title: $gettext('Target'),
      key: 'target',
      minWidth: 220,
      render: (_, row) =>
        row.type === 'project' ? (
          <Flex vertical className="gap-1">
            <Input
              size="small"
              value={targets[row.key]?.path ?? row.target_path}
              placeholder={$gettext('Target directory')}
              onChange={(e) => patchTarget(row.key, { path: e.target.value })}
            />
            <Input
              size="small"
              value={targets[row.key]?.user ?? ''}
              placeholder={$gettext('Run as')}
              onChange={(e) => patchTarget(row.key, { user: e.target.value })}
            />
          </Flex>
        ) : (
          row.target_name
        ),
    },
    !isMobile && {
      title: $gettext('Notes'),
      key: 'notes',
      minWidth: 220,
      render: (_, row) => <Notes errors={blockedOf(row)} warnings={row.warnings ?? []} empty="-" />,
    },
  ]

  return (
    <>
      <TableToolbar
        extra={
          <>
            <Checkbox checked={skip_blocked} onChange={(e) => handleSkipBlocked(e.target.checked)}>
              {$gettext('Skip blocked resources during migration')}
            </Checkbox>
            <Checkbox
              checked={stop_source}
              onChange={(e) => onPlanChange({ stop_source: e.target.checked })}
            >
              {$gettext('Stop running services while backups are created')}
            </Checkbox>
            <RefreshButton loading={loading} onClick={() => run(handleRefresh)} />
          </>
        }
      >
        <Typography.Text type="secondary">
          {$gettext('Source: %{ panel }', { panel: source.panel })} {source.version}
        </Typography.Text>
      </TableToolbar>
      <DataTable<MigrationResource>
        rowKey="key"
        size="small"
        striped
        loading={loading}
        columns={columns.filter((column) => !!column)}
        dataSource={items}
        rowSelection={{
          selectedRowKeys: selected,
          onChange: (keys) => handleSelect(keys as string[]),
          getCheckboxProps: ({ key }) => ({ disabled: !skip_blocked && !movable.has(key) }),
          // 自带的全选只管当前页
          columnTitle: (
            <Checkbox
              checked={allSelected}
              indeterminate={selected.length > 0 && !allSelected}
              onChange={() => onPlanChange({ selected: allSelected ? [] : selectable })}
            />
          ),
        }}
        pagination={pagination}
      />
      <StickyBar className="justify-end">
        <Button onClick={onBack}>{$gettext('Back')}</Button>
        <ConfirmDialog
          title={$gettext('Start migration')}
          content={$gettext('Are you sure you want to start migrating the selected resources?')}
          okText={$gettext('Start migration')}
          disabled={selected.length === 0 || hasBlocked}
          onConfirm={handleStart}
        >
          <AppButton type="primary" disabled={loading} onClick={handleInvalid}>
            {$gettext('Start migration (%{ count })', { count: selected.length })}
          </AppButton>
        </ConfirmDialog>
      </StickyBar>
    </>
  )
}
