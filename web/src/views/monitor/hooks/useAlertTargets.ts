import { useQuery } from '@tanstack/react-query'

import app from '@/api/panel/app'
import cert from '@/api/panel/cert'
import container from '@/api/panel/container'
import database from '@/api/panel/database'
import home from '@/api/panel/home'
import project from '@/api/panel/project'
import systemctl from '@/api/panel/systemctl'
import { fetchWebsites } from '@/api/panel/website'
import { muteAlert } from '@/utils/http'

const namesOf = (rows: any[] | null, key = 'name'): string[] => (rows ?? []).map((row) => row[key])

const mounts = async () => namesOf((await home.current([], [])).disk_usage, 'path')
const disks = async () => namesOf((await home.current([], [])).disk_io)
const nets = async () => namesOf((await home.current([], [])).net)
const websites = async () => namesOf(await fetchWebsites())

const sources: Record<string, () => Promise<string[]>> = {
  disk: mounts,
  disk_inode: mounts,
  disk_read: disks,
  disk_write: disks,
  net_in: nets,
  net_out: nets,
  website_5xx: websites,
  website_error: websites,
  website_expire: websites,
  service: async () =>
    namesOf(await systemctl.units())
      .filter((name) => name.endsWith('.service'))
      .map((name) => name.slice(0, -'.service'.length)),
  project: async () => namesOf((await project.list('all', 1, 10000)).items),
  container: async () => namesOf((await container.containerList(1, 10000)).items),
  app: async () => namesOf((await app.list(1, 10000, undefined, undefined, true)).items, 'slug'),
  database: async () => namesOf(((await database.serverList(1, 10000)) as any).items),
  cert_expire: async () => (await cert.certs(1, 10000)).items.flatMap((row: any) => row.domains),
}

/** 告警对象的候选，查不到时为空，由用户手填 */
export function useAlertTargets(type: string) {
  const { data } = useQuery({
    queryKey: ['alert', 'targets', type],
    queryFn: () => muteAlert(() => sources[type]!()),
    enabled: type in sources,
  })
  return data ?? []
}
