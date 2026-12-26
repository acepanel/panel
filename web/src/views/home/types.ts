/** 首页用到的字段，完整结构见接口文档 */
export interface Realtime {
  time: string
  cpus: {
    cpu: number
    physicalId: string
    cores: number
    modelName: string
    mhz: number
    cacheSize: number
  }[]
  percent: number
  percents: number[]
  load: { load1: number; load5: number; load15: number }
  mem: {
    total: number
    available: number
    used: number
    usedPercent: number
    free: number
    active: number
    inactive: number
    buffers: number
    cached: number
    shared: number
    commitLimit: number
    committedAS: number
    swapTotal: number
    swapFree: number
  }
  net: { bytesSent: number; bytesRecv: number }[]
  disk_io: { readBytes: number; writeBytes: number; readTime: number; writeTime: number }[] | null
  disk_usage:
    | {
        path: string
        fstype: string
        total: number
        used: number
        usedPercent: number
        inodesTotal: number
        inodesUsed: number
        inodesFree: number
        inodesUsedPercent: number
      }[]
    | null
}

export interface ProcessStat {
  pid: number
  name: string
  username: string
  command: string
  value: number
  read?: number
  write?: number
}
