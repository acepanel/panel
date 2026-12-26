import cron from '@/api/panel/cron'
import file from '@/api/panel/file'
import type { Pair } from '@/components/common/PairInput'
import { decodeBase64 } from '@/utils/common'
import { muteAlert } from '@/utils/http'

import { taskTypeLabel } from './taskType'

const defaultModel = () => ({
  id: 0,
  name: '',
  type: 'shell',
  targets: [] as string[],
  backup_name: '{name}',
  keep: 1,
  sub_type: 'website',
  flock: false,
  storage: 0,
  script:
    '#!/bin/bash\nexport PATH=/bin:/sbin:/usr/bin:/usr/sbin:/usr/local/bin:/usr/local/sbin:$PATH\n\n',
  time: '*/30 * * * *',
  url: '',
  method: 'GET',
  headers: [] as Pair[],
  body: '',
  timeout: 10,
  insecure: false,
  retries: 0,
})

export type Model = ReturnType<typeof defaultModel>

/** 各类型缺省的执行时间与保留份数 */
export const scheduleOf = (type: string) => {
  if (type === 'backup') return { time: '30 2 * * *', keep: 7 }
  if (type === 'cutoff') return { time: '0 0 * * *', keep: 30 }
  return { time: '*/30 * * * *', keep: 1 }
}

export const defaultTargets = (subType: string) => {
  // Redis/Valkey 为整实例备份，无库名
  if (['redis', 'valkey'].includes(subType)) return [subType]
  return subType === 'path' ? [''] : []
}

export const generateName = ({ type, sub_type, targets, method, url }: Model) => {
  if (type === 'shell') return ''
  if (type === 'url' && url) return `${method} - ${url}`
  const names = targets.filter(Boolean).join(', ')
  return [taskTypeLabel(type, sub_type), names].filter(Boolean).join(' - ')
}

/** 创建时预先选好的类型和对象 */
export interface TaskPreset {
  type: string
  sub_type?: string
  targets?: string[]
}

export const createModel = (preset?: TaskPreset): Model => {
  const model = { ...defaultModel(), ...preset }
  if (!preset) return model
  const targets = preset.targets ?? defaultTargets(model.sub_type)
  const next = { ...model, targets, ...scheduleOf(model.type) }
  return { ...next, name: generateName(next) }
}

export const fetchTask = async (id: number): Promise<{ model: Model; createdAt: string }> => {
  const {
    name,
    type,
    time,
    shell,
    config,
    created_at: createdAt,
  } = await muteAlert(() => cron.get(id))
  const script =
    type === 'shell' ? decodeBase64((await muteAlert(() => file.content(shell))).content) : ''
  const model = {
    id,
    name,
    type,
    time,
    script,
    targets: config.targets || [],
    backup_name: config.backup_name || '{name}',
    keep: config.keep || 1,
    sub_type: config.type,
    flock: config.flock,
    storage: config.storage,
    url: config.url,
    method: config.method || 'GET',
    headers: Object.entries<string>(config.headers || {}).map(([key, value]) => ({ key, value })),
    body: config.body,
    timeout: config.timeout,
    insecure: config.insecure,
    retries: config.retries,
  }
  return { model, createdAt }
}
