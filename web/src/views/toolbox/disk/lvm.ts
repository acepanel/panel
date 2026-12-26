/** 设备、卷组、大小、空闲 */
export type PhysicalVolume = Record<'field_0' | 'field_1' | 'field_2' | 'field_3', string>
/** 名称、物理卷数、逻辑卷数、大小、空闲 */
export type VolumeGroup = PhysicalVolume & Record<'field_4', string>
/** 名称、卷组、大小、路径 */
export type LogicalVolume = PhysicalVolume

export interface LvmInfo {
  pvs: PhysicalVolume[] | null
  vgs: VolumeGroup[] | null
  lvs: LogicalVolume[] | null
}

const SIZE = /(<?)([\d.]+)([kmgtp])$/i

/** 10.00g 显示为 10.00 GB */
export const lvmSize = (size: string) =>
  size.replace(SIZE, (_, less, value, unit) => `${less}${value} ${unit.toUpperCase()}B`)

/** 最多可用的整数 GB，<200.00g 表示略小于 200，此时为 199 */
export const toGB = (size: string) => {
  const [, less, value, unit] = SIZE.exec(size) ?? []
  if (!value || !unit) return 0
  const scale = 1024 ** ('kmgtp'.indexOf(unit.toLowerCase()) - 2)
  // 原值四舍五入到两位小数
  return less ? Math.ceil(Number(value) * scale) - 1 : Math.floor((Number(value) + 0.005) * scale)
}
