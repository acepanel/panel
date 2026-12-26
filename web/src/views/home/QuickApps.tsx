import { useMutation, useQuery } from '@tanstack/react-query'
import { Button, Card, Empty, Flex, Skeleton, Spin, Typography } from 'antd'
import { lazy, Suspense } from 'react'
import { Link } from 'react-router'

import app from '@/api/panel/app'
import home from '@/api/panel/home'
import { DragHandle } from '@/components/common/DragHandle'
import type SortableListType from '@/components/common/SortableList'
import LocalIcon from '@/components/custom/LocalIcon'
import LoadError from '@/components/system/LoadError'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { openPage } from '@/utils/navigation'
import { queryClient } from '@/utils/query'

// 拖拽库较大，不进首屏
const SortableList = lazy(
  () => import('@/components/common/SortableList'),
) as unknown as typeof SortableListType

interface HomeApp {
  slug: string
  name: string
  version: string
}

const appsKey = ['home', 'apps']

export default function QuickApps() {
  const { data, error, refetch } = useQuery<HomeApp[]>({
    queryKey: appsKey,
    queryFn: () => muteAlert(() => home.apps()),
  })
  const { mutateAsync, isPending, variables } = useMutation({
    mutationFn: async (next: HomeApp[]) => {
      await app.updateOrder(next.map(({ slug }) => slug))
      queryClient.setQueryData(appsKey, next)
    },
  })
  // 保存期间先按新顺序显示，失败时自动恢复
  const apps = isPending ? variables : data

  const handleMove = async (from: number, to: number) => {
    await mutateAsync(apps!.toSpliced(from, 1).toSpliced(to, 0, apps![from]!))
    message.success($gettext('Order updated'))
  }

  const renderApps = () => {
    if (!apps) {
      if (error) return <LoadError error={error} onRetry={refetch} />
      return <Skeleton active paragraph={{ rows: 5 }} />
    }
    if (!apps.length) {
      return (
        <Empty description={$gettext('You have not set any apps to display here!')}>
          <Button type="primary" onClick={() => openPage('/app', 'app')}>
            {$gettext('Apps')}
          </Button>
        </Empty>
      )
    }
    return (
      <Spin spinning={isPending}>
        <div className="grid grid-cols-[repeat(auto-fill,minmax(9.375rem,1fr))] gap-3 max-md:gap-2">
          <Suspense
            fallback={apps.map((item) => (
              <AppTile key={item.slug} {...item} />
            ))}
          >
            <SortableList
              items={apps.map((item) => ({ ...item, _id: item.slug }))}
              onMove={handleMove}
              disabled={isPending}
            >
              {(item) => <AppTile {...item} />}
            </SortableList>
          </Suspense>
        </div>
      </Spin>
    )
  }

  return (
    <Card variant="borderless" title={$gettext('Quick Apps')}>
      {renderApps()}
    </Card>
  )
}

function AppTile({ slug, name, version }: HomeApp) {
  return (
    <Link
      to={`/apps/${slug}`}
      draggable={false}
      className="group relative block rounded-md border border-border-default p-3 transition-colors hover:border-brand"
    >
      <Flex align="center" gap="small">
        <LocalIcon type="app" name={slug} size={28} />
        <Flex vertical className="min-w-0 flex-1">
          <Typography.Text strong ellipsis={{ tooltip: name }}>
            {name}
          </Typography.Text>
          <Typography.Text type="secondary" className="text-xs" ellipsis={{ tooltip: version }}>
            {version}
          </Typography.Text>
        </Flex>
      </Flex>
      <span className="absolute end-1 bottom-2.5 opacity-0 transition-opacity *:size-6 group-hover:opacity-100 focus-within:opacity-100 pointer-coarse:bottom-1.5 pointer-coarse:opacity-100 pointer-coarse:*:size-8">
        <DragHandle />
      </span>
    </Link>
  )
}
