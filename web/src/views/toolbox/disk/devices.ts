import { queryClient } from '@/utils/query'

/** lsblk 的设备树 */
export interface BlockDevice {
  name: string
  size: number
  /** disk、part、lvm、crypt、raid1 等 */
  type: string
  mountpoint: string | null
  fstype: string | null
  uuid?: string | null
  model?: string | null
  children?: BlockDevice[]
}

interface DiskUsage {
  size: string
  used: string
  avail: string
  percent: string
}

export interface DiskListData {
  disks: BlockDevice[] | null
  /** 以挂载点为键 */
  df: Record<string, DiskUsage> | null
}

/** 整盘，不含容量为 0 的空读卡器和未连接的 nbd */
export const isDisk = ({ type, size }: BlockDevice) => type === 'disk' && size > 0

export const listKey = ['toolbox-disk', 'list']

/** 设备、LVM、fstab 互相影响，一起重取 */
export const refreshDisks = () => void queryClient.invalidateQueries({ queryKey: ['toolbox-disk'] })

const withDescendants = (device: BlockDevice): BlockDevice[] => [
  device,
  ...(device.children ?? []).flatMap(withDescendants),
]

/** 盘上的分区与卷，没有分区时为盘本身 */
export const volumesOf = (disk: BlockDevice) => {
  const [self, ...volumes] = withDescendants(disk)
  return volumes.length > 0 ? volumes : [self!]
}

// 根可能挂在分区下的 LVM 或加密卷上
export const isSystemDisk = (disk: BlockDevice) =>
  withDescendants(disk).some(({ mountpoint }) => mountpoint === '/')

/** 未挂载、没有子设备，也不是 LVM 或 RAID 的成员 */
export const isIdle = ({ mountpoint, fstype, children }: BlockDevice) =>
  !mountpoint && !children?.length && !fstype?.endsWith('_member')

export const isMountable = (device: BlockDevice) =>
  isIdle(device) && !!device.fstype && !['swap', 'crypto_LUKS'].includes(device.fstype)

/** 被 LVM、RAID 或加密卷占用时内核不允许重新分区 */
export const isInitializable = (disk: BlockDevice) =>
  !isSystemDisk(disk) && volumesOf(disk).every(({ type }) => type === 'disk' || type === 'part')

/** 相对 /dev 的路径 */
export const devicePath = ({ name, type }: BlockDevice) =>
  type === 'lvm' || type === 'crypt' ? `mapper/${name}` : name

/** 盘名以数字结尾时分区号前加 p */
export const firstPartition = (disk: string) => (/\d$/.test(disk) ? `${disk}p1` : `${disk}1`)

/** 接口不返回介质类型，只在名称或型号能看出时给出 */
export const mediaOf = ({ name, model }: BlockDevice) => {
  if (/ssd|nvme/i.test(`${name} ${model}`)) return 'SSD'
  return /(^|\s)(ST|WD)\d/.test(model ?? '') ? 'HDD' : undefined
}
