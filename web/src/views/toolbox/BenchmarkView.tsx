import {
  DashboardOutlined,
  HddOutlined,
  LoadingOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { Alert, Card, Flex, Progress, Skeleton, Typography } from 'antd'
import { Fragment, useRef, useState } from 'react'

import benchmark, {
  type BenchmarkCpu,
  type BenchmarkDisk,
  type BenchmarkMachine,
  type BenchmarkMemory,
} from '@/api/panel/toolbox-benchmark'
import { CpuOutlined, MemoryOutlined } from '@/components/custom/icons'
import AppButton from '@/components/system/AppButton'
import LoadError from '@/components/system/LoadError'
import { useDraft } from '@/hooks/useDraft'
import { useRetained } from '@/hooks/useRetained'
import type { IconType } from '@/types/icon'
import { formatBytes } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

// 主流云服务器的得分水平
const BASELINE = 1000

const cpuTests = () => [
  { name: 'image', title: $gettext('Image Processing') },
  { name: 'matrix', title: $gettext('Matrix Multiplication') },
  { name: 'sort', title: $gettext('Data Sorting') },
  { name: 'encryption', title: $gettext('AES Encryption') },
  { name: 'compression', title: $gettext('Compression/Decompression') },
  { name: 'physics', title: $gettext('Physics Simulation') },
  { name: 'json', title: $gettext('JSON Parsing') },
]

type CpuResults = Record<string, BenchmarkCpu | undefined>

// 等权几何平均，避免单项主导总分
const geomean = (scores: number[]) =>
  Math.round(Math.exp(scores.reduce((sum, score) => sum + Math.log(score), 0) / scores.length))

/** 全部项目完成后才有总分 */
const cpuTotal = (cpu: CpuResults) => {
  const tests = cpuTests()
  const results = tests.flatMap(({ name }) => cpu[name] ?? [])
  const [first] = results
  if (!first || results.length < tests.length) return undefined
  return {
    single: geomean(results.map((result) => result.single)),
    multi: geomean(results.map((result) => result.multi)),
    threads: first.threads,
  }
}

/** 同类指标用同一单位，便于比较 */
const formatNumber = (value?: number, divisor = 1, digits = 0) =>
  value === undefined
    ? undefined
    : (value / divisor).toLocaleString(undefined, {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      })

const GB = 1024 ** 3
const MB = 1024 ** 2

interface Results {
  cpu: CpuResults
  memory?: BenchmarkMemory
  disk?: BenchmarkDisk
  /** 失败项目的原因，键为测试名 */
  failures: Record<string, string>
}

const noResults: Results = { cpu: {}, failures: {} }

export default function BenchmarkView() {
  // 为空表示没有在跑分
  const [progress, setProgress] = useState<{ name: string; title: string; done: number }>()
  // 切换标签后仍能看到上次的结果
  const {
    draft: results = noResults,
    setDraft: setResults,
    getDraft: getResults,
  } = useDraft<Results>(['toolbox-benchmark', 'results'], null)
  const { cpu, memory, disk, failures } = results
  const disposed = useRef(false)

  const {
    data: machine,
    error,
    refetch,
  } = useQuery<BenchmarkMachine>({
    queryKey: ['toolbox-benchmark', 'machine'],
    queryFn: () => muteAlert(() => benchmark.machine()),
  })

  // 固定的标签页隐藏时继续，移除后不再测下一项
  useRetained(() => () => {
    disposed.current = true
  })

  const tests = [
    ...cpuTests(),
    { name: 'memory', title: $gettext('Memory') },
    { name: 'disk', title: $gettext('Disk') },
  ]

  const handleTest = async () => {
    setResults(noResults)
    const patch = (update: (prev: Results) => Partial<Results>) => {
      const prev = getResults() ?? noResults
      setResults({ ...prev, ...update(prev) })
    }
    for (const [done, { name, title }] of tests.entries()) {
      if (disposed.current) return
      setProgress({ name, title, done })
      try {
        const result = await benchmark.test(name)
        patch((prev) =>
          name === 'memory' || name === 'disk'
            ? { [name]: result }
            : { cpu: { ...prev.cpu, [name]: result } },
        )
      } catch (error: any) {
        patch((prev) => ({ failures: { ...prev.failures, [name]: error.message } }))
      }
    }
    setProgress(undefined)
  }

  const total = cpuTotal(cpu)
  const threads = total?.threads ?? machine?.threads
  const cpuRunning = cpuTests().some(({ name }) => name === progress?.name)
  const cpuFailure = cpuTests()
    .map(({ name }) => failures[name])
    .find(Boolean)

  return (
    <Flex vertical gap="medium">
      <Card>
        <Flex wrap align="center" justify="space-between" gap="medium">
          <Flex align="center" gap="medium" className="min-w-0">
            <DashboardOutlined className="text-4xl text-brand" />
            {error ? (
              <LoadError error={error} onRetry={refetch} />
            ) : (
              <Skeleton active loading={!machine} title={{ width: '15rem' }} paragraph={false}>
                <div className="min-w-0">
                  <div className="truncate text-lg font-semibold">
                    {machine?.model || $gettext('Unknown')}
                  </div>
                  <Flex wrap className="gap-x-4 text-text-secondary">
                    {!!machine?.cores && (
                      <span>
                        {$gettext('Cores')} {machine.cores}
                      </span>
                    )}
                    {!!machine?.threads && (
                      <span>
                        {$gettext('Threads')} {machine.threads}
                      </span>
                    )}
                    {!!machine?.memory && (
                      <span>
                        {$gettext('Memory')} {formatBytes(machine.memory)}
                      </span>
                    )}
                  </Flex>
                </div>
              </Skeleton>
            )}
          </Flex>
          <AppButton type="primary" onClick={handleTest}>
            {progress
              ? `${$gettext('Benchmarking...')} ${progress.done}/${tests.length}`
              : $gettext('Start Benchmark')}
          </AppButton>
        </Flex>
        {progress && (
          <div className="mt-4 text-text-secondary">
            {$gettext('Current project: %{ current }', { current: progress.title })}
            <Progress
              status="active"
              showInfo={false}
              percent={(progress.done / tests.length) * 100}
            />
          </div>
        )}
        <Typography.Paragraph type="secondary" className="mt-4 mb-0">
          {$gettext('A score of 1000 is roughly the level of a mainstream cloud server.')}{' '}
          {$gettext(
            'Benchmark results are for reference only and may differ from actual performance due to system resource scheduling, caching, and other factors!',
          )}
        </Typography.Paragraph>
      </Card>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <ScoreCard
          icon={ThunderboltOutlined}
          label={$gettext('Single-Core')}
          score={total?.single}
          running={cpuRunning}
          failed={!!cpuFailure}
        />
        <ScoreCard
          icon={CpuOutlined}
          label={
            threads ? $gettext('Multi-Core (×%{ threads })', { threads }) : $gettext('Multi-Core')
          }
          score={total?.multi}
          running={cpuRunning}
          failed={!!cpuFailure}
        />
        <ScoreCard
          icon={MemoryOutlined}
          label={$gettext('Memory')}
          score={memory?.score}
          running={progress?.name === 'memory'}
          failed={!!failures.memory}
        />
        <ScoreCard
          icon={HddOutlined}
          label={$gettext('Disk')}
          score={disk?.score}
          running={progress?.name === 'disk'}
          failed={!!failures.disk}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-5">
        <Card title={$gettext('CPU')} className="xl:col-span-3">
          {cpuFailure && <Alert showIcon type="error" className="mb-4" title={cpuFailure} />}
          <CpuScores results={cpu} failures={failures} current={progress?.name} />
        </Card>
        <Flex vertical gap="medium" className="xl:col-span-2">
          <MetricCard
            title={$gettext('Memory')}
            failure={failures.memory}
            items={[
              [$gettext('Memory Bandwidth'), formatNumber(memory?.bandwidth, GB, 1), 'GB/s'],
              [$gettext('Memory Latency'), formatNumber(memory?.latency, 1, 1), 'ns'],
            ]}
          />
          <MetricCard
            // 与左侧底边对齐
            className="flex-1"
            title={$gettext('Disk')}
            failure={failures.disk}
            items={[
              [$gettext('Sequential Read'), formatNumber(disk?.seq_read, MB, 1), 'MB/s'],
              [$gettext('Sequential Write'), formatNumber(disk?.seq_write, MB, 1), 'MB/s'],
              [$gettext('4K Random Read'), formatNumber(disk?.rand_read), 'IOPS'],
              [$gettext('4K Random Write'), formatNumber(disk?.rand_write), 'IOPS'],
            ]}
          />
        </Flex>
      </div>
    </Flex>
  )
}

interface ScoreCardProps {
  icon: IconType
  label: string
  score?: number
  running: boolean
  failed: boolean
}

function ScoreCard({ icon: Icon, label, score, running, failed }: ScoreCardProps) {
  const renderScore = () => {
    if (running) return <LoadingOutlined className="text-xl text-brand" />
    if (failed) return <span className="text-base text-error">{$gettext('Failed')}</span>
    return score?.toLocaleString() ?? '-'
  }

  return (
    <Card>
      <div className="flex flex-col gap-x-2 md:flex-row md:items-center">
        <span className="text-text-secondary">
          <Icon className="me-2 text-brand" />
          {label}
        </span>
        <span className="ms-auto flex h-8 items-center text-2xl tabular-nums">{renderScore()}</span>
      </div>
    </Card>
  )
}

interface MetricCardProps {
  className?: string
  title: string
  failure?: string
  items: [label: string, value: string | undefined, unit: string][]
}

function MetricCard({ className, title, failure, items }: MetricCardProps) {
  return (
    <Card title={title} className={className}>
      {failure ? (
        <Alert showIcon type="error" title={failure} />
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-x-2 gap-y-3">
          {items.map(([label, value = '-', unit]) => (
            <Fragment key={label}>
              <span className="text-text-secondary">{label}</span>
              <span className="text-right text-lg tabular-nums">{value}</span>
              <span className="text-text-secondary">{unit}</span>
            </Fragment>
          ))}
        </div>
      )}
    </Card>
  )
}

// 表头与各分项共用，保证列对齐
const rowClass =
  'grid grid-cols-[minmax(0,1fr)_5.5rem_5.5rem] items-center gap-x-2 gap-y-1 md:grid-cols-[minmax(0,5fr)_6fr_5.5rem_5.5rem] md:gap-x-4'

interface CpuScoresProps {
  results: CpuResults
  failures: Record<string, string>
  current?: string
}

function CpuScores({ results, failures, current }: CpuScoresProps) {
  const scores = Object.values(results).flatMap((result) =>
    result ? [result.single, result.multi] : [],
  )
  const scale = Math.max(2 * BASELINE, ...scores)
  const percent = (score = 0) => `${(score / scale) * 100}%`

  return (
    <Flex vertical gap="medium">
      <div className={`${rowClass} text-xs text-text-secondary`}>
        <span />
        <div className="relative hidden h-5 md:block">
          <span className="absolute -translate-x-1/2" style={{ left: percent(BASELINE) }}>
            {BASELINE}
          </span>
        </div>
        <Flex align="center" justify="end" className="gap-1.5">
          <span className="size-2 flex-none rounded-full bg-brand" />
          {$gettext('Single-Core')}
        </Flex>
        <Flex align="center" justify="end" className="gap-1.5">
          <span className="size-2 flex-none rounded-full bg-brand opacity-40" />
          {$gettext('Multi-Core')}
        </Flex>
      </div>
      {cpuTests().map(({ name, title }) => (
        <div key={name} className={rowClass}>
          {/* 名称较长时在斜杠后换行 */}
          <span>
            {title.replace('/', '/\u200b')}
            {name === current && <LoadingOutlined className="ms-2 text-brand" />}
          </span>
          <div className="relative col-span-3 row-start-2 md:col-span-1 md:row-start-auto">
            <div className="h-1.5 overflow-hidden rounded-full bg-bg-subtle">
              <div
                className="h-full rounded-full bg-brand transition-all duration-500"
                style={{ width: percent(results[name]?.single) }}
              />
            </div>
            <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-bg-subtle">
              <div
                className="h-full rounded-full bg-brand opacity-40 transition-all duration-500"
                style={{ width: percent(results[name]?.multi) }}
              />
            </div>
            <span
              className="absolute -inset-y-0.5 border-l border-dashed border-text-tertiary"
              style={{ left: percent(BASELINE) }}
            />
          </div>
          <span className="text-right tabular-nums">
            {failures[name] ? (
              <span className="text-error">{$gettext('Failed')}</span>
            ) : (
              (results[name]?.single.toLocaleString() ?? '-')
            )}
          </span>
          <span className="text-right text-text-secondary tabular-nums">
            {results[name]?.multi.toLocaleString() ?? '-'}
          </span>
        </div>
      ))}
    </Flex>
  )
}
