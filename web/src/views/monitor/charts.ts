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

interface NetSeries {
  name: string
  tx: string[]
  rx: string[]
}

interface DiskSeries {
  name: string
  read_speed: string[]
  write_speed: string[]
}

/** 容量单位为 MB，速率单位为 KB/s */
export interface MonitorData {
  /** 没有采样时各序列均为 null */
  times: string[] | null
  load: { load1: number[]; load5: number[]; load15: number[] }
  cpu: { percent: string[] }
  mem: { total: string; used: string[] }
  swap: { used: string[] }
  net: NetSeries[]
  disk_io: DiskSeries[]
  top_processes: TopProcesses[]
}

interface Line {
  name: string
  values: number[]
}

export interface Chart {
  lines: Line[]
  /** 标题右侧的统计，一行一项，与标题同义的不写名称 */
  stats: { name?: string; values: number[] }[]
  format: (value: number) => string
  yAxis: EChartsOption['yAxis']
  /** 数值换算到坐标轴单位的除数 */
  divisor?: number
  /** 悬停时附在数值下面的进程表 */
  processes?: (index: number) => string
}

const KB = 1024
const MB = 1024 ** 2

const numbers = (values: (number | string)[], factor = 1) =>
  values.map((value) => Number(value) * factor)

const maxOf = (values: number[]) => values.reduce((max, value) => Math.max(max, value), 0)

const sumOf = (rows: number[][]) =>
  (rows[0] ?? []).map((_, i) => rows.reduce((sum, row) => sum + row[i]!, 0))

const axisLabel = (unit: string) => ({
  formatter: (value: number) => `${Number(value.toFixed(1))}${unit}`,
})

export const loadChart = ({ load }: MonitorData): Chart => {
  const recent = { name: $gettext('1 minute'), values: load.load1 }
  return {
    lines: [
      recent,
      { name: $gettext('5 minutes'), values: load.load5 },
      { name: $gettext('15 minutes'), values: load.load15 },
    ],
    stats: [recent],
    format: (value) => value.toFixed(2),
    yAxis: { type: 'value' },
  }
}

export const cpuChart = ({ cpu, top_processes }: MonitorData): Chart => {
  const values = numbers(cpu.percent)
  return {
    lines: [{ name: $gettext('Usage'), values }],
    stats: [{ values }],
    format: (value) => `${value.toFixed(2)}%`,
    yAxis: { type: 'value', min: 0, max: 100, axisLabel: axisLabel('%') },
    processes: (index) =>
      processTable(top_processes[index]?.cpu, ['CPU%'], (proc) => [`${proc.value.toFixed(1)}%`]),
  }
}

export const memoryChart = ({ mem, swap, top_processes }: MonitorData): Chart => {
  const values = numbers(mem.used, MB)
  const swapUsed = numbers(swap.used, MB)
  // Swap 可能比内存大
  const top = Math.max(Number(mem.total) * MB, maxOf(swapUsed))
  const { unit, divisor } = byteScale(top)
  return {
    lines: [
      { name: $gettext('Memory'), values },
      { name: 'Swap', values: swapUsed },
    ],
    stats: [{ values }],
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
  devices: { name: string; out: string[]; in: string[] }[],
  labels: { out: string; in: string },
): Chart => {
  const rows = devices.map((device) => ({
    name: device.name,
    out: numbers(device.out, KB),
    in: numbers(device.in, KB),
  }))
  const lines = rows.flatMap((row) => [
    { name: `${row.name} ${labels.out}`, values: row.out },
    { name: `${row.name} ${labels.in}`, values: row.in },
  ])
  const { unit, divisor } = byteScale(maxOf(lines.map(({ values }) => maxOf(values))))
  return {
    lines,
    stats: [
      { name: labels.out, values: sumOf(rows.map((row) => row.out)) },
      { name: labels.in, values: sumOf(rows.map((row) => row.in)) },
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
      .map((disk) => ({ name: disk.name, out: disk.read_speed, in: disk.write_speed })),
    { out: $gettext('Read'), in: $gettext('Write') },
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
      .map((device) => ({ name: device.name, out: device.tx, in: device.rx })),
    { out: $gettext('Upload'), in: $gettext('Download') },
  )

const diskOf = (name: string) =>
  name.replace(/^((?:s|h|v|xv)d[a-z]+)\d+$|^((?:nvme|mmcblk).*\d)p\d+$/, '$1$2')

/** 缺省显示流量最大的两个设备；分区的读写已计入所在磁盘 */
export function busiestDevices(devices: { name: string; speeds: string[][] }[]) {
  const names = devices.map(({ name }) => name)
  return devices
    .filter(({ name }) => diskOf(name) === name || !names.includes(diskOf(name)))
    .map(({ name, speeds }) => ({
      name,
      total: speeds.flat().reduce((sum, value) => sum + Number(value), 0),
    }))
    .toSorted((a, b) => b.total - a.total)
    .slice(0, 2)
    .map(({ name }) => name)
}

export const statsOf = (values: number[]) => ({
  current: values.at(-1) ?? 0,
  average: values.reduce((sum, value) => sum + value, 0) / (values.length || 1),
  max: maxOf(values),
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
  chart: Chart
  token: GlobalToken
  /** 界面放大倍数 */
  scale: number
  /** 图例左侧留给设备筛选的宽度，滚动图例的 right 不生效 */
  legendStart: number
}

export function toOption({
  timeline,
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
        return `<div class="text-xs"><div class="mb-1 font-semibold">${formatDateTime(time)}</div>${values.join('')}${processes?.(index) ?? ''}</div>`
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
