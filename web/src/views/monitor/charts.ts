import type { GlobalToken } from 'antd'
import dayjs from 'dayjs'
import type { EChartsOption } from 'echarts'
import { format as echartsFormat } from 'echarts/core'

import { formatDateTime } from '@/utils/common'
import { byteScale, formatBytes, formatSpeed } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import type { ProcessStat } from '@/views/home/types'

interface TopProcesses {
  cpu: ProcessStat[]
  memory: ProcessStat[]
  disk_io: ProcessStat[]
}

/** 每点取所在时段的峰值，平均值按全部采样计算 */
interface Series {
  values: number[]
  current: number
  average: number
}

/** 网卡为收发，磁盘为读写 */
interface Device {
  name: string
  in: Series
  out: Series
}

/** 容量单位为字节，速率单位为字节每秒 */
export interface MonitorData {
  /** 没有采样时为 null */
  times: string[] | null
  /** 每点覆盖的分钟数 */
  interval: number
  load1: Series
  load5: Series
  load15: Series
  cpu: Series
  memory: Series
  memory_total: number
  swap: Series
  net: Device[]
  disk_io: Device[]
  top_processes: TopProcesses[]
}

interface Line {
  name: string
  values: number[]
}

export interface Chart {
  lines: Line[]
  /** 标题右侧的统计，一行一项，多条曲线时求和，与标题同义的不写名称 */
  stats: { name?: string; series: Series[] }[]
  format: (value: number) => string
  yAxis: EChartsOption['yAxis']
  /** 数值换算到坐标轴单位的除数 */
  divisor?: number
  /** 悬停时附在数值下面的进程表 */
  processes?: (index: number) => string
}

const maxOf = (values: number[]) => values.reduce((max, value) => Math.max(max, value), 0)

const axisLabel = (unit: string) => ({
  formatter: (value: number) => `${Number(value.toFixed(1))}${unit}`,
})

export const loadChart = ({ load1, load5, load15 }: MonitorData): Chart => {
  const name = $gettext('1 minute')
  return {
    lines: [
      { name, values: load1.values },
      { name: $gettext('5 minutes'), values: load5.values },
      { name: $gettext('15 minutes'), values: load15.values },
    ],
    stats: [{ name, series: [load1] }],
    format: (value) => value.toFixed(2),
    yAxis: { type: 'value' },
  }
}

export const cpuChart = ({ cpu, top_processes }: MonitorData): Chart => ({
  lines: [{ name: $gettext('Usage'), values: cpu.values }],
  stats: [{ series: [cpu] }],
  format: (value) => `${value.toFixed(2)}%`,
  yAxis: { type: 'value', min: 0, max: 100, axisLabel: axisLabel('%') },
  processes: (index) =>
    processTable(top_processes[index]?.cpu, ['CPU%'], (proc) => [`${proc.value.toFixed(1)}%`]),
})

export const memoryChart = ({ memory, memory_total, swap, top_processes }: MonitorData): Chart => {
  // Swap 可能比内存大
  const top = Math.max(memory_total, maxOf(swap.values))
  const { unit, divisor } = byteScale(top)
  return {
    lines: [
      { name: $gettext('Memory'), values: memory.values },
      { name: 'Swap', values: swap.values },
    ],
    stats: [{ series: [memory] }],
    format: formatBytes,
    yAxis: {
      type: 'value',
      min: 0,
      max: top / divisor,
      interval: top / divisor / 4,
      axisLabel: axisLabel(` ${unit}`),
    },
    divisor,
    processes: (index) =>
      processTable(top_processes[index]?.memory, [$gettext('Memory')], (proc) => [
        formatBytes(proc.value),
      ]),
  }
}

/** 每个设备进出各一条线，统计为所选设备之和 */
const speedChart = (
  devices: { name: string; first: Series; second: Series }[],
  labels: [first: string, second: string],
): Chart => {
  const lines = devices.flatMap(({ name, first, second }) => [
    { name: `${name} ${labels[0]}`, values: first.values },
    { name: `${name} ${labels[1]}`, values: second.values },
  ])
  const { unit, divisor } = byteScale(maxOf(lines.map(({ values }) => maxOf(values))))
  return {
    lines,
    stats: [
      { name: labels[0], series: devices.map(({ first }) => first) },
      { name: labels[1], series: devices.map(({ second }) => second) },
    ],
    format: formatSpeed,
    yAxis: { type: 'value', axisLabel: axisLabel(` ${unit}/s`) },
    divisor,
  }
}

export const diskChart = ({ disk_io, top_processes }: MonitorData, names: string[]): Chart => ({
  ...speedChart(
    disk_io
      .filter(({ name }) => names.includes(name))
      .map((disk) => ({ name: disk.name, first: disk.in, second: disk.out })),
    [$gettext('Read'), $gettext('Write')],
  ),
  processes: (index) =>
    processTable(
      top_processes[index]?.disk_io,
      [$gettext('Total Read'), $gettext('Total Write')],
      (proc) => [formatBytes(proc.read || 0), formatBytes(proc.write || 0)],
    ),
})

export const networkChart = ({ net }: MonitorData, names: string[]): Chart =>
  speedChart(
    net
      .filter(({ name }) => names.includes(name))
      .map((nic) => ({ name: nic.name, first: nic.out, second: nic.in })),
    [$gettext('Upload'), $gettext('Download')],
  )

const diskOf = (name: string) =>
  name.replace(/^((?:s|h|v|xv)d[a-z]+)\d+$|^((?:nvme|mmcblk).*\d)p\d+$/, '$1$2')

/** 缺省显示流量最大的两个设备；分区的读写已计入所在磁盘 */
export function busiestDevices(devices: Device[]) {
  const names = devices.map(({ name }) => name)
  const flow = (device: Device) => device.in.average + device.out.average
  return devices
    .filter(({ name }) => diskOf(name) === name || !names.includes(diskOf(name)))
    .toSorted((a, b) => flow(b) - flow(a))
    .slice(0, 2)
    .map(({ name }) => name)
}

const sumOf = (values: number[]) => values.reduce((sum, value) => sum + value, 0)

export const statsOf = (series: Series[]) => ({
  current: sumOf(series.map(({ current }) => current)),
  average: sumOf(series.map(({ average }) => average)),
  max: maxOf(
    (series[0]?.values ?? []).map((_, i) => sumOf(series.map(({ values }) => values[i]!))),
  ),
})

interface Point {
  time: number
  /** 采样下标，断开处没有 */
  index?: number
}

/** 采样间隔突然变大处插入空点，使折线断开 */
export function toTimeline(times: string[]): Point[] {
  const at = times.map((time) => dayjs(time).valueOf())
  return at.flatMap((time, index) => {
    const prev = at[index - 1]
    if (prev === undefined) return { time, index }
    // 与前后的间隔比较，调整过采集间隔的不算中断
    const before = prev - (at[index - 2] ?? prev)
    const after = (at[index + 1] ?? time) - time
    const usual = Math.max(before, after)
    const broken = usual > 0 && time - prev > usual * 3
    return broken ? [{ time: (prev + time) / 2 }, { time, index }] : { time, index }
  })
}

interface OptionParams {
  timeline: Point[]
  /** 每点覆盖的分钟数 */
  interval: number
  chart: Chart
  token: GlobalToken
  /** 界面放大倍数 */
  scale: number
  /** 图例左侧留给设备筛选的宽度，滚动图例的 right 不生效 */
  legendStart: number
}

export function toOption({
  timeline,
  interval,
  chart: { lines, format, yAxis, divisor = 1, processes },
  token,
  scale,
  legendStart,
}: OptionParams): EChartsOption {
  const px = (value: number) => Math.round(value * scale)
  // 跨天时只写时刻分不清是哪天
  const multiDay = dayjs(timeline.at(-1)!.time).diff(timeline[0]!.time, 'day') > 0
  const clock = multiDay ? '{MM}-{dd} {HH}:{mm}' : '{HH}:{mm}'

  return {
    grid: { bottom: px(36) },
    legend: { type: 'scroll', left: px(legendStart) },
    tooltip: {
      trigger: 'axis',
      enterable: !!processes,
      // 手机上进程表可能比屏幕宽，可横向滚动
      className: 'max-w-screen overflow-x-auto',
      position: placeTooltip,
      formatter: (params: any) => {
        const { time, index } = timeline[params[0].dataIndex]!
        if (index === undefined) return ''
        const values = params.map(
          ({ marker, seriesName, seriesIndex }: any) =>
            `<div>${marker} ${echartsFormat.encodeHTML(seriesName)}: ${format(lines[seriesIndex]!.values[index]!)}</div>`,
        )
        const until =
          interval > 1 ? ` - ${dayjs(time).add(interval, 'minute').format('HH:mm:ss')}` : ''
        return `<div class="text-xs"><div class="mb-1 font-semibold">${formatDateTime(time)}${until}</div>${values.join('')}${processes?.(index) ?? ''}</div>`
      },
    },
    xAxis: {
      type: 'time',
      axisLabel: {
        hideOverlap: true,
        formatter: {
          year: '{yyyy}-{MM}-{dd}',
          month: '{MM}-{dd}',
          day: '{MM}-{dd}',
          hour: clock,
          minute: clock,
          second: '{HH}:{mm}:{ss}',
        },
      },
    },
    yAxis,
    // 外观同 antd 的 Slider
    dataZoom: {
      type: 'slider',
      start: 0,
      end: 100,
      bottom: px(4),
      height: px(8),
      showDataShadow: false,
      // 横轴已显示范围，标签在两端会被裁掉
      showDetail: false,
      // 关闭框选后才能直接拖动滑轨平移
      brushSelect: false,
      borderColor: 'transparent',
      borderRadius: 4,
      backgroundColor: token.colorFillTertiary,
      fillerColor: token.colorFill,
      handleIcon: 'circle',
      handleSize: px(14),
      handleStyle: {
        color: token.colorBgContainer,
        borderColor: token.colorTextQuaternary,
        borderWidth: 2,
      },
      emphasis: { handleStyle: { borderColor: token.colorPrimary } },
    },
    series: lines.map(({ name, values }) => ({
      name,
      type: 'line',
      // 点数远多于像素时降采样，保留峰值
      sampling: 'lttb',
      lineStyle: { width: 1.5 },
      ...(lines.length === 1 && { areaStyle: { opacity: 0.12 } }),
      data: timeline.map(({ time, index }) => [
        time,
        index === undefined ? null : values[index]! / divisor,
      ]),
    })),
  }
}

/** 同默认的指针右下方，放不下时翻到另一侧，边界取整个页面 */
function placeTooltip(
  [x, y]: [number, number],
  _params: unknown,
  dom: unknown,
  _rect: unknown,
  { contentSize: [width, height] }: { contentSize: [number, number] },
): [number, number] {
  const chart = (dom as HTMLElement).parentElement!.getBoundingClientRect()
  const page = (dom as HTMLElement).closest('section')!.getBoundingClientRect()
  const place = (pointer: number, size: number, start: number, end: number) =>
    pointer + 20 + size <= end ? pointer + 20 : Math.max(pointer - 20 - size, start)
  return [
    place(chart.left + x, width, page.left, page.right) - chart.left,
    place(chart.top + y, height, page.top, page.bottom) - chart.top,
  ]
}

/** 进程字段不可信，拼入 HTML 前先截断再转义 */
function encodeText(text: string, maxLength: number): string {
  return echartsFormat.encodeHTML(text.length > maxLength ? `${text.slice(0, maxLength)}...` : text)
}

/** 当时占用最高的进程 */
function processTable(
  procs: ProcessStat[] | null | undefined,
  metricHeaders: string[],
  metricValues: (proc: ProcessStat) => string[],
): string {
  if (!procs?.length) return ''
  const headers = [
    'PID',
    $gettext('Process'),
    ...metricHeaders,
    $gettext('User'),
    $gettext('Command'),
  ]
  const rows = procs.map((proc) => [
    String(proc.pid),
    encodeText(proc.name, 16),
    ...metricValues(proc),
    encodeText(proc.username, 10),
    encodeText(proc.command, 30),
  ])
  const th = headers.map(
    (text) => `<th class="border-b border-border-strong px-1.5 py-0.5 text-left">${text}</th>`,
  )
  const tr = rows.map(
    (cells) => `<tr>${cells.map((text) => `<td class="px-1.5 py-0.5">${text}</td>`).join('')}</tr>`,
  )
  return `<table class="mt-2 w-full whitespace-nowrap"><tr>${th.join('')}</tr>${tr.join('')}</table>`
}
