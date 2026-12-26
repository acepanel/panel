import { useQuery } from '@tanstack/react-query'
import { Card, Collapse, Flex, Spin, Tag, Typography } from 'antd'

import home from '@/api/panel/home'
import InfoList from '@/components/system/InfoList'
import LoadState from '@/components/system/LoadState'
import RefreshButton from '@/components/system/RefreshButton'
import SubTabs, { SubTabsExtra } from '@/components/system/SubTabs'
import { formatDateTime, formatDuration } from '@/utils/common'
import { formatBytes } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

import NoteExtra from './NoteExtra'

const formatNs = (ns: number) => {
  if (ns < 1000) return `${ns} ns`
  if (ns < 1e6) return `${(ns / 1000).toFixed(2)} us`
  if (ns < 1e9) return `${(ns / 1e6).toFixed(2)} ms`
  return `${(ns / 1e9).toFixed(2)} s`
}

export default function PanelView() {
  return (
    <SubTabs
      items={[
        { key: 'runtime', label: $gettext('Runtime'), children: <RuntimeInfo /> },
        { key: 'goroutines', label: 'Goroutines', children: <Goroutines /> },
      ]}
    />
  )
}

function RuntimeInfo() {
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['home', 'runtimeInfo'],
    queryFn: () => muteAlert(() => home.runtimeInfo()),
  })
  if (error || !data) return <LoadState error={error} onRetry={refetch} />

  return (
    <Flex vertical gap="medium">
      <SubTabsExtra>
        <RefreshButton loading={isFetching} onClick={refetch} />
      </SubTabsExtra>
      <Card title={$gettext('Basic Info')}>
        <InfoList
          items={[
            [$gettext('Uptime'), formatDuration(data.uptime)],
            ['Go', data.go_version],
            [$gettext('Goroutines'), data.goroutines.toLocaleString()],
            [$gettext('CPU Cores'), data.num_cpu],
            [$gettext('Cgo Calls'), data.num_cgo_call.toLocaleString()],
          ]}
        />
      </Card>
      <Card title={$gettext('Memory')}>
        <InfoList
          items={[
            [$gettext('Allocated'), formatBytes(data.memory_alloc)],
            [$gettext('Total Allocated'), formatBytes(data.memory_total)],
            [$gettext('System'), formatBytes(data.memory_sys)],
            [$gettext('Lookups'), data.memory_lookups.toLocaleString()],
            [$gettext('Mallocs'), data.memory_mallocs.toLocaleString()],
            [$gettext('Frees'), data.memory_frees.toLocaleString()],
          ]}
        />
      </Card>
      <Card title="Heap">
        <InfoList
          items={[
            [$gettext('Allocated'), formatBytes(data.heap_alloc)],
            [$gettext('System'), formatBytes(data.heap_sys)],
            [$gettext('Idle'), formatBytes(data.heap_idle)],
            [$gettext('In Use'), formatBytes(data.heap_inuse)],
            [$gettext('Released'), formatBytes(data.heap_released)],
            [$gettext('Objects'), data.heap_objects.toLocaleString()],
          ]}
        />
      </Card>
      <Card title="Stack / MSpan / MCache">
        <InfoList
          items={[
            [$gettext('Stack In Use'), formatBytes(data.stack_inuse)],
            [$gettext('Stack Sys'), formatBytes(data.stack_sys)],
            [$gettext('MSpan In Use'), formatBytes(data.mspan_inuse)],
            [$gettext('MSpan Sys'), formatBytes(data.mspan_sys)],
            [$gettext('MCache In Use'), formatBytes(data.mcache_inuse)],
            [$gettext('MCache Sys'), formatBytes(data.mcache_sys)],
            [$gettext('BuckHash Sys'), formatBytes(data.buck_hash_sys)],
            [$gettext('Other Sys'), formatBytes(data.other_sys)],
          ]}
        />
      </Card>
      <Card title="GC">
        <InfoList
          items={[
            [$gettext('GC Runs'), data.gc_num.toLocaleString()],
            [$gettext('Forced GC Runs'), data.gc_num_forced.toLocaleString()],
            [$gettext('GC Pause Total'), formatNs(data.gc_pause_total)],
            [$gettext('Last GC'), data.gc_last ? formatDateTime(data.gc_last / 1e6) : '-'],
            [$gettext('Next GC Target'), formatBytes(data.gc_next)],
            [$gettext('GC Sys'), formatBytes(data.gc_sys)],
            [$gettext('GC CPU Fraction'), `${(data.gc_cpu_fraction * 100).toFixed(4)}%`],
          ]}
        />
      </Card>
    </Flex>
  )
}

function Goroutines() {
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['home', 'goroutines'],
    queryFn: () => muteAlert(() => home.goroutines()),
  })
  const goroutines: { id: number; state: string; stack: string }[] = data ?? []

  return (
    <>
      <NoteExtra
        note={data && $gettext('Total: %{ count }', { count: goroutines.length })}
        loading={isFetching}
        onRefresh={refetch}
      />
      {error || !data ? (
        <LoadState error={error} onRetry={refetch} />
      ) : (
        <Spin spinning={isFetching}>
          <Collapse
            items={goroutines.map(({ id, state, stack }) => ({
              key: id,
              label: (
                <Flex wrap align="center" gap="small">
                  <Tag color={state === 'running' ? 'green' : undefined}>{state}</Tag>
                  <Typography.Text type="secondary">goroutine {id}</Typography.Text>
                </Flex>
              ),
              children: (
                <pre className="max-h-[60vh] overflow-auto font-mono break-all whitespace-pre-wrap">
                  {stack}
                </pre>
              ),
            }))}
          />
        </Spin>
      )}
    </>
  )
}
