<script setup lang="ts">
defineOptions({
  name: 'monitor-system',
})

import type { EChartsOption } from 'echarts'
import { LineChart } from 'echarts/charts'
import {
  DataZoomComponent,
  GridComponent,
  LegendComponent,
  TitleComponent,
  TooltipComponent,
} from 'echarts/components'
import { format, use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import VChart from 'vue-echarts'
import { useGettext } from 'vue3-gettext'

import monitor from '@/api/panel/monitor'
import { formatBytes } from '@/utils/file'
import type { ProcessStat } from '@/views/home/types'
import DeviceFilter from '@/views/monitor/DeviceFilter.vue'
import TimeRangePicker, { type TimePreset } from '@/views/monitor/TimeRangePicker.vue'

const { $gettext } = useGettext()

use([
  CanvasRenderer,
  LineChart,
  TitleComponent,
  TooltipComponent,
  LegendComponent,
  GridComponent,
  DataZoomComponent,
])

function getTimeRange(
  preset: TimePreset,
  customRange?: [number, number],
): { start: number; end: number } {
  const now = new Date()
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()

  switch (preset) {
    case 'yesterday': {
      const yesterdayStart = todayStart - 24 * 60 * 60 * 1000
      return { start: yesterdayStart, end: todayStart }
    }
    case 'today':
      return { start: todayStart, end: Date.now() }
    case 'week': {
      const weekStart = todayStart - 7 * 24 * 60 * 60 * 1000
      return { start: weekStart, end: Date.now() }
    }
    case 'custom':
      if (customRange) {
        return { start: customRange[0], end: customRange[1] }
      }
      return { start: todayStart, end: Date.now() }
    default:
      return { start: todayStart, end: Date.now() }
  }
}

interface TopProcesses {
  cpu: ProcessStat[]
  memory: ProcessStat[]
  disk_io: ProcessStat[]
}

interface MonitorData {
  times: string[]
  load: { load1: number[]; load5: number[]; load15: number[] }
  cpu: { percent: string[] }
  mem: { total: string; available: string[]; used: string[] }
  swap: { total: string; used: string[]; free: string[] }
  net: Array<{ name: string; sent: string[]; recv: string[]; tx: string[]; rx: string[] }>
  disk_io: Array<{
    name: string
    read_bytes: string[]
    write_bytes: string[]
    read_speed: string[]
    write_speed: string[]
  }>
  top_processes: TopProcesses[]
}

const emptyData: MonitorData = {
  times: [],
  load: { load1: [], load5: [], load15: [] },
  cpu: { percent: [] },
  mem: { total: '0', available: [], used: [] },
  swap: { total: '0', used: [], free: [] },
  net: [],
  disk_io: [],
  top_processes: [],
}

// 五个图表共用同一初始范围，首屏请求才能合并
const today = getTimeRange('today')

const useChart = () => {
  const time = ref({ ...today, preset: 'today' as TimePreset })
  const { loading, data } = useWatcher(
    () => monitor.list(time.value.start, time.value.end),
    [time],
    { initialData: emptyData, debounce: [300], immediate: true },
  )
  const setRange = (preset: TimePreset, customRange?: [number, number]) => {
    time.value = { ...getTimeRange(preset, customRange), preset }
  }
  return { time, loading, data, setRange }
}

const { time: loadTime, loading: loadLoading, data: loadData, setRange: setLoadRange } = useChart()
const { time: cpuTime, loading: cpuLoading, data: cpuData, setRange: setCpuRange } = useChart()
const { time: memTime, loading: memLoading, data: memData, setRange: setMemRange } = useChart()
const { time: netTime, loading: netLoading, data: netData, setRange: setNetRange } = useChart()
const {
  time: diskIOTime,
  loading: diskIOLoading,
  data: diskIOData,
  setRange: setDiskIORange,
} = useChart()

const selectedNetDevices = ref<string[]>([])
const selectedDisks = ref<string[]>([])

const availableNetDevices = computed(() => {
  return netData.value?.net?.map((d: { name: string }) => d.name) || []
})

const availableDisks = computed(() => {
  return diskIOData.value?.disk_io?.map((d: { name: string }) => d.name) || []
})

// 仅首次拿到设备列表时全选，之后保留用户的选择
const selectAllOnce = (selected: Ref<string[]>) => {
  let initialized = false
  return (devices: string[]) => {
    if (initialized || devices.length === 0) return
    initialized = true
    selected.value = [...devices]
  }
}
watch(availableNetDevices, selectAllOnce(selectedNetDevices))
watch(availableDisks, selectAllOnce(selectedDisks))

// 输入单位为 KB/s
function formatSpeed(value: number | string): string {
  const num = typeof value === 'string' ? parseFloat(value) : value
  if (isNaN(num)) return '0 KB/s'
  if (num >= 1024 * 1024) {
    return `${(num / 1024 / 1024).toFixed(2)} GB/s`
  } else if (num >= 1024) {
    return `${(num / 1024).toFixed(2)} MB/s`
  }
  return `${num.toFixed(2)} KB/s`
}

// 输入单位为 MB
function formatMemory(value: number | string): string {
  const num = typeof value === 'string' ? parseFloat(value) : value
  if (isNaN(num)) return '0 MB'
  if (num >= 1024) {
    return `${(num / 1024).toFixed(2)} GB`
  }
  return `${num.toFixed(2)} MB`
}

// 进程字段不可信，拼入 HTML 前须先截断再转义
function truncateStr(str: string, maxLen: number): string {
  if (!str) return ''
  return str.length > maxLen ? str.slice(0, maxLen) + '...' : str
}

const procTableStyle = `margin-top:8px;border-collapse:collapse;width:100%;font-size:11px`
const procThStyle = `padding:2px 6px;text-align:left;border-bottom:1px solid rgba(128,128,128,0.3);white-space:nowrap`
const procTdStyle = `padding:2px 6px;white-space:nowrap`

function buildProcessTable(
  procs: ProcessStat[] | undefined,
  metricHeaders: string[],
  metricValues: (proc: ProcessStat) => string[],
): string {
  if (!procs || procs.length === 0) return ''
  const headers = [
    'PID',
    $gettext('Process'),
    ...metricHeaders,
    $gettext('User'),
    $gettext('Command'),
  ]
  let html = `<table style="${procTableStyle}"><tr>`
  html += headers.map((text) => `<th style="${procThStyle}">${text}</th>`).join('')
  html += `</tr>`
  for (const proc of procs) {
    const cells = [
      String(proc.pid),
      format.encodeHTML(truncateStr(proc.name, 16)),
      ...metricValues(proc),
      format.encodeHTML(truncateStr(proc.username, 10)),
      format.encodeHTML(truncateStr(proc.command, 30)),
    ]
    html += `<tr>${cells.map((text) => `<td style="${procTdStyle}">${text}</td>`).join('')}</tr>`
  }
  html += `</table>`
  return html
}

function processTooltip(
  params: any,
  formatValue: (value: any) => string,
  table: (dataIndex: number) => string,
): string {
  if (!Array.isArray(params) || params.length === 0) return ''
  let html = `<div style="font-size:12px"><div style="margin-bottom:4px;font-weight:bold">${format.encodeHTML(params[0].name)}</div>`
  for (const p of params) {
    html += `<div>${p.marker} ${format.encodeHTML(p.seriesName)}: ${formatValue(p.value)}</div>`
  }
  html += table(params[0].dataIndex)
  html += `</div>`
  return html
}

function createBaseOption(valueFormatter?: any, timeRangeMs?: number) {
  const oneDayMs = 24 * 60 * 60 * 1000
  const hourInterval = timeRangeMs && timeRangeMs > oneDayMs ? 4 : 2

  const xAxisConfig = {
    type: 'category' as const,
    boundaryGap: false,
    data: [] as string[],
    axisLabel: {
      // 手机宽度下整点刻度仍会重叠
      hideOverlap: true,
      interval: (index: number, value: string) => {
        const timePart = value.split(' ')[1] || ''
        const hour = parseInt(timePart.split(':')[0] || '0', 10)
        const minute = parseInt(timePart.split(':')[1] || '0', 10)
        return minute === 0 && hour % hourInterval === 0
      },
      formatter: (value: string) => {
        const parts = value.split(' ')
        const datePart = parts[0] || ''
        const timePart = parts[1] || value
        const dateMatch = datePart.match(/\d{2}-\d{2}$/)
        const shortDate = dateMatch ? dateMatch[0] : datePart
        return `${shortDate}\n${timePart}`
      },
    },
  }
  return {
    tooltip: {
      trigger: 'axis' as const,
      valueFormatter: valueFormatter,
    },
    legend: {
      type: 'scroll' as const,
      left: 20,
      top: 0,
    },
    grid: {
      left: 60,
      right: 20,
      top: 50,
      bottom: 80,
    },
    xAxis: xAxisConfig,
    yAxis: [
      {
        type: 'value' as const,
      },
    ],
    dataZoom: {
      type: 'slider' as const,
      show: true,
      realtime: true,
      start: 0,
      end: 100,
      bottom: 10,
    },
  }
}

const loadOption = computed<EChartsOption>(() => {
  const timeRange = loadTime.value.end - loadTime.value.start
  const base = createBaseOption(undefined, timeRange)
  return {
    ...base,
    xAxis: { ...base.xAxis, data: loadData.value?.times || [] },
    series: [
      {
        name: $gettext('1 minute'),
        type: 'line',
        smooth: true,
        data: loadData.value?.load?.load1 || [],
        markPoint: {
          data: [
            { type: 'max', name: $gettext('Maximum') },
            { type: 'min', name: $gettext('Minimum') },
          ],
        },
        markLine: {
          data: [{ type: 'average', name: $gettext('Average') }],
        },
      },
      {
        name: $gettext('5 minutes'),
        type: 'line',
        smooth: true,
        data: loadData.value?.load?.load5 || [],
      },
      {
        name: $gettext('15 minutes'),
        type: 'line',
        smooth: true,
        data: loadData.value?.load?.load15 || [],
      },
    ],
  }
})

const cpuOption = computed<EChartsOption>(() => {
  const timeRange = cpuTime.value.end - cpuTime.value.start
  const base = createBaseOption(undefined, timeRange)
  return {
    ...base,
    tooltip: {
      trigger: 'axis',
      enterable: true,
      formatter: (params: any) =>
        processTooltip(
          params,
          (value) => `${value}%`,
          (idx) =>
            buildProcessTable(cpuData.value?.top_processes?.[idx]?.cpu, ['CPU%'], (proc) => [
              `${proc.value.toFixed(1)}%`,
            ]),
        ),
    },
    xAxis: { ...base.xAxis, data: cpuData.value?.times || [] },
    yAxis: [
      {
        type: 'value',
        name: $gettext('Usage %'),
        min: 0,
        max: 100,
        axisLabel: {
          formatter: '{value}%',
        },
      },
    ],
    series: [
      {
        name: $gettext('Usage'),
        type: 'line',
        smooth: true,
        areaStyle: {
          opacity: 0.3,
        },
        data: cpuData.value?.cpu?.percent || [],
        markPoint: {
          data: [
            { type: 'max', name: $gettext('Maximum') },
            { type: 'min', name: $gettext('Minimum') },
          ],
        },
        markLine: {
          data: [{ type: 'average', name: $gettext('Average') }],
        },
      },
    ],
  }
})

const memOption = computed<EChartsOption>(() => {
  const timeRange = memTime.value.end - memTime.value.start
  const base = createBaseOption(undefined, timeRange)
  const total = parseFloat(memData.value?.mem?.total || '0')
  return {
    ...base,
    tooltip: {
      trigger: 'axis',
      enterable: true,
      formatter: (params: any) =>
        processTooltip(params, formatMemory, (idx) =>
          buildProcessTable(
            memData.value?.top_processes?.[idx]?.memory,
            [$gettext('Memory')],
            (proc) => [formatBytes(proc.value)],
          ),
        ),
    },
    legend: {
      ...base.legend,
      data: [$gettext('Memory'), 'Swap'],
    },
    xAxis: { ...base.xAxis, data: memData.value?.times || [] },
    yAxis: [
      {
        type: 'value',
        name: $gettext('Unit MB'),
        min: 0,
        max: total > 0 ? total : undefined,
        axisLabel: {
          formatter: '{value} M',
        },
      },
    ],
    series: [
      {
        name: $gettext('Memory'),
        type: 'line',
        smooth: true,
        areaStyle: {
          opacity: 0.3,
        },
        data: memData.value?.mem?.used || [],
        markPoint: {
          data: [
            { type: 'max', name: $gettext('Maximum') },
            { type: 'min', name: $gettext('Minimum') },
          ],
        },
        markLine: {
          data: [{ type: 'average', name: $gettext('Average') }],
        },
      },
      {
        name: 'Swap',
        type: 'line',
        smooth: true,
        data: memData.value?.swap?.used || [],
      },
    ],
  }
})

const netOption = computed<EChartsOption>(() => {
  const timeRange = netTime.value.end - netTime.value.start
  const base = createBaseOption(formatSpeed, timeRange)

  const devices =
    netData.value?.net?.filter((d: { name: string }) =>
      selectedNetDevices.value.includes(d.name),
    ) || []

  const series: any[] = []
  devices.forEach((device: { name: string; tx: string[]; rx: string[] }) => {
    series.push({
      name: `${device.name} ${$gettext('Upload')}`,
      type: 'line',
      smooth: true,
      data: device.tx,
    })
    series.push({
      name: `${device.name} ${$gettext('Download')}`,
      type: 'line',
      smooth: true,
      data: device.rx,
    })
  })

  return {
    ...base,
    xAxis: { ...base.xAxis, data: netData.value?.times || [] },
    yAxis: [
      {
        type: 'value',
        name: 'KB/s',
        axisLabel: {
          formatter: '{value}',
        },
      },
    ],
    series,
  }
})

const diskIOOption = computed<EChartsOption>(() => {
  const timeRange = diskIOTime.value.end - diskIOTime.value.start
  const base = createBaseOption(undefined, timeRange)

  const disks =
    diskIOData.value?.disk_io?.filter((d: { name: string }) =>
      selectedDisks.value.includes(d.name),
    ) || []

  const series: any[] = []
  disks.forEach((disk: { name: string; read_speed: string[]; write_speed: string[] }) => {
    series.push({
      name: `${disk.name} ${$gettext('Read')}`,
      type: 'line',
      smooth: true,
      areaStyle: {
        opacity: 0.3,
      },
      data: disk.read_speed,
    })
    series.push({
      name: `${disk.name} ${$gettext('Write')}`,
      type: 'line',
      smooth: true,
      areaStyle: {
        opacity: 0.3,
      },
      data: disk.write_speed,
    })
  })

  return {
    ...base,
    tooltip: {
      trigger: 'axis',
      enterable: true,
      formatter: (params: any) =>
        processTooltip(params, formatSpeed, (idx) =>
          buildProcessTable(
            diskIOData.value?.top_processes?.[idx]?.disk_io,
            [$gettext('Total Read'), $gettext('Total Write')],
            (proc) => [formatBytes(proc.read || 0), formatBytes(proc.write || 0)],
          ),
        ),
    },
    xAxis: { ...base.xAxis, data: diskIOData.value?.times || [] },
    yAxis: [
      {
        type: 'value',
        name: 'KB/s',
        axisLabel: {
          formatter: '{value}',
        },
      },
    ],
    series,
  }
})
</script>

<template>
  <div class="flex flex-col gap-6">
    <n-card :bordered="false">
      <template #header>
        <div class="flex flex-wrap gap-2 items-center justify-between">
          <span class="font-bold">{{ $gettext('Load') }}</span>
          <time-range-picker :preset="loadTime.preset" @change="setLoadRange" />
        </div>
      </template>
      <n-spin :show="loadLoading">
        <v-chart class="h-300px" :option="loadOption" autoresize />
      </n-spin>
    </n-card>

    <div class="gap-6 grid grid-cols-1 lg:grid-cols-2">
      <n-card :bordered="false">
        <template #header>
          <div class="flex flex-wrap gap-2 items-center justify-between">
            <span class="font-bold">CPU</span>
            <time-range-picker :preset="cpuTime.preset" @change="setCpuRange" />
          </div>
        </template>
        <n-spin :show="cpuLoading">
          <v-chart class="h-300px" :option="cpuOption" autoresize />
        </n-spin>
      </n-card>

      <n-card :bordered="false">
        <template #header>
          <div class="flex flex-wrap gap-2 items-center justify-between">
            <span class="font-bold">{{ $gettext('Memory') }}</span>
            <time-range-picker :preset="memTime.preset" @change="setMemRange" />
          </div>
        </template>
        <n-spin :show="memLoading">
          <v-chart class="h-300px" :option="memOption" autoresize />
        </n-spin>
      </n-card>
    </div>

    <div class="gap-6 grid grid-cols-1 lg:grid-cols-2">
      <n-card :bordered="false">
        <template #header>
          <div class="flex flex-col gap-2">
            <div class="flex flex-wrap gap-2 items-center justify-between">
              <span class="font-bold">{{ $gettext('Disk I/O') }}</span>
              <time-range-picker :preset="diskIOTime.preset" @change="setDiskIORange" />
            </div>
            <device-filter
              v-if="availableDisks.length > 0"
              v-model:value="selectedDisks"
              :options="availableDisks"
            />
          </div>
        </template>
        <n-spin :show="diskIOLoading">
          <v-chart class="h-300px" :option="diskIOOption" autoresize />
        </n-spin>
      </n-card>

      <n-card :bordered="false">
        <template #header>
          <div class="flex flex-col gap-2">
            <div class="flex flex-wrap gap-2 items-center justify-between">
              <span class="font-bold">{{ $gettext('Network') }}</span>
              <time-range-picker :preset="netTime.preset" @change="setNetRange" />
            </div>
            <device-filter
              v-if="availableNetDevices.length > 0"
              v-model:value="selectedNetDevices"
              :options="availableNetDevices"
            />
          </div>
        </template>
        <n-spin :show="netLoading">
          <v-chart class="h-300px" :option="netOption" autoresize />
        </n-spin>
      </n-card>
    </div>
  </div>
</template>

<style scoped lang="scss"></style>
