/** 字节数的纵轴，刻度间隔取 2 的幂，换算成 KB、MB 后没有零头 */
export function byteAxis(peak: number, ticks: number, format: (value: number) => string) {
  const scale = Math.max(peak, 4096)
  const interval = 2 ** Math.ceil(Math.log2(scale / ticks))

  return {
    type: 'value',
    min: 0,
    max: Math.ceil(scale / interval) * interval,
    interval,
    axisLabel: { formatter: (value: number) => format(value).replace('.00', '') },
  }
}
