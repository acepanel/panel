import type { Pair } from '@/components/common/PairInput'
import { SECOND } from '@/utils/common'

/** 端口写成 80 或 8000-8010 */
export interface Port {
  host: string
  host_port: string
  container_port: string
  protocol: string
}

export interface Volume {
  host: string
  container: string
  mode: string
}

export interface Ulimit {
  name: string
  soft: number | null
  hard: number | null
}

export interface Device {
  host: string
  container: string
  permissions: string
}

export type ContainerModel = ReturnType<typeof defaultModel>

export const defaultModel = () => ({
  name: '',
  image: '',
  hostname: '',
  static_ip: '',
  network_aliases: [] as string[],
  dns: [] as string[],
  extra_hosts: [] as string[],
  publish_all_ports: false,
  ports: [] as Port[],
  network: '',
  volumes: [] as Volume[],
  tmpfs: [] as Pair[],
  cpus: 0,
  memory: 0,
  cpu_shares: 1024,
  shm_size: 0,
  ulimits: [] as Ulimit[],
  env: [] as Pair[],
  labels: [] as Pair[],
  command: [] as string[],
  entrypoint: [] as string[],
  working_dir: '',
  user: '',
  restart_policy: 'unless-stopped',
  tty: false,
  open_stdin: false,
  auto_remove: false,
  privileged: false,
  init: false,
  readonly_rootfs: false,
  stop_signal: '',
  stop_timeout: 0,
  healthcheck: { test: [] as string[], interval: 0, timeout: 0, start_period: 0, retries: 0 },
  cap_add: [] as string[],
  cap_drop: [] as string[],
  security_opt: [] as string[],
  devices: [] as Device[],
  sysctls: [] as Pair[],
})

const toMB = (bytes?: number) => Math.round((bytes || 0) / 1024 / 1024)
// 时长单位为纳秒
const toSeconds = (duration?: number) => Math.round((duration || 0) / SECOND)
const toPairs = (record?: Record<string, unknown> | null): Pair[] =>
  Object.entries(record || {}).map(([key, value]) => ({ key, value: String(value) }))
// Docker 回显的能力带 CAP_ 前缀
const toCapabilities = (caps?: string[] | null) =>
  (caps || []).map((cap) => cap.replace(/^CAP_/, ''))

const toPorts = (bindings?: Record<string, any[] | null> | null): Port[] =>
  Object.entries(bindings || {}).flatMap(([containerPort, hosts]) => {
    const [port, protocol] = containerPort.split('/')
    return (hosts || []).map((binding) => ({
      host: binding.HostIp || '',
      host_port: binding.HostPort || '',
      container_port: port!,
      protocol: protocol || 'tcp',
    }))
  })

const toVolume = (bind: string): Volume => {
  const [host = '', container = '', mode] = bind.split(':')
  return { host, container, mode: mode || 'rw' }
}

const toEnv = (env: string): Pair => {
  const [key = '', ...rest] = env.split('=')
  return { key, value: rest.join('=') }
}

/** 由 inspect 结果还原创建参数 */
export function fromInspect(info: any): ContainerModel {
  const config = info.Config || {}
  const host = info.HostConfig || {}
  const healthcheck = config.Healthcheck || {}
  // Docker 以短 ID 作默认主机名和网络别名，不回填
  const shortId = String(info.Id || '').slice(0, 12)

  // 接入多个网络时优先取 NetworkMode 指向的主网络
  const networks = info.NetworkSettings?.Networks || {}
  const names = Object.keys(networks)
  const network = names.includes(host.NetworkMode) ? host.NetworkMode : (names[0] ?? '')
  const endpoint = networks[network]

  return {
    name: String(info.Name || '').replace(/^\//, ''),
    image: config.Image || '',
    hostname: config.Hostname === shortId ? '' : config.Hostname || '',
    // 只有 IPAMConfig 里的才是指定的静态 IP
    static_ip: endpoint?.IPAMConfig?.IPv4Address || endpoint?.IPAMConfig?.IPv6Address || '',
    network_aliases: (endpoint?.Aliases || []).filter((alias: string) => alias !== shortId),
    dns: host.Dns || [],
    extra_hosts: host.ExtraHosts || [],
    publish_all_ports: !!host.PublishAllPorts,
    ports: toPorts(host.PortBindings),
    network,
    volumes: (host.Binds || []).map(toVolume),
    tmpfs: toPairs(host.Tmpfs),
    cpus: (host.NanoCpus || 0) / 1e9,
    memory: toMB(host.Memory),
    cpu_shares: host.CpuShares || 1024,
    shm_size: toMB(host.ShmSize),
    ulimits: (host.Ulimits || []).map((ulimit: any) => ({
      name: ulimit.Name,
      soft: ulimit.Soft,
      hard: ulimit.Hard,
    })),
    env: (config.Env || []).map(toEnv),
    labels: toPairs(config.Labels),
    command: config.Cmd || [],
    entrypoint: config.Entrypoint || [],
    working_dir: config.WorkingDir || '',
    user: config.User || '',
    restart_policy: host.RestartPolicy?.Name || 'no',
    tty: !!config.Tty,
    open_stdin: !!config.OpenStdin,
    auto_remove: !!host.AutoRemove,
    privileged: !!host.Privileged,
    init: !!host.Init,
    readonly_rootfs: !!host.ReadonlyRootfs,
    stop_signal: config.StopSignal || '',
    stop_timeout: config.StopTimeout || 0,
    healthcheck: {
      test: healthcheck.Test || [],
      interval: toSeconds(healthcheck.Interval),
      timeout: toSeconds(healthcheck.Timeout),
      start_period: toSeconds(healthcheck.StartPeriod),
      retries: healthcheck.Retries || 0,
    },
    cap_add: toCapabilities(host.CapAdd),
    cap_drop: toCapabilities(host.CapDrop),
    security_opt: host.SecurityOpt || [],
    devices: (host.Devices || []).map((device: any) => ({
      host: device.PathOnHost,
      container: device.PathInContainer,
      permissions: device.CgroupPermissions,
    })),
    sysctls: toPairs(host.Sysctls),
  }
}

/** 起止端口，写法不对时为 undefined */
export const parseRange = (text: string): [start: number, end: number] | undefined => {
  const [, from, to = from] = /^(\d+)(?:-(\d+))?$/.exec(text.trim()) ?? []
  const start = Number(from)
  const end = Number(to)
  return start >= 1 && start <= end && end <= 65535 ? [start, end] : undefined
}

/** 创建与更新接口的参数 */
export function toPayload(model: ContainerModel) {
  const filled = ({ key, value }: Pair) => key || value

  return {
    ...model,
    // Docker 不允许与自动移除同时使用
    restart_policy: model.auto_remove ? 'no' : model.restart_policy,
    ports: model.ports.map(({ host, host_port, container_port, protocol }) => {
      const [container_start, container_end] = parseRange(container_port) ?? []
      const [host_start, host_end] = parseRange(host_port) ?? []
      return { container_start, container_end, host_start, host_end, host, protocol }
    }),
    // 空行不提交，Docker 不接受
    network_aliases: model.network_aliases.filter(Boolean),
    dns: model.dns.filter(Boolean),
    extra_hosts: model.extra_hosts.filter(Boolean),
    security_opt: model.security_opt.filter(Boolean),
    env: model.env.filter(filled),
    labels: model.labels.filter(filled),
    tmpfs: model.tmpfs.filter(filled),
    sysctls: model.sysctls.filter(filled),
  }
}

/** 折叠分组包含的字段 */
const optionGroups = {
  network: ['hostname', 'static_ip', 'network_aliases', 'dns', 'extra_hosts'],
  startup: ['command', 'entrypoint', 'working_dir', 'user', 'tty', 'open_stdin', 'init'],
  resources: ['memory', 'cpus', 'cpu_shares', 'shm_size', 'ulimits'],
  health: ['healthcheck'],
  security: [
    'privileged',
    'readonly_rootfs',
    'cap_add',
    'cap_drop',
    'security_opt',
    'devices',
    'sysctls',
  ],
  other: ['labels', 'tmpfs', 'stop_signal', 'stop_timeout', 'auto_remove'],
} satisfies Record<string, (keyof ContainerModel)[]>

export type OptionGroup = keyof typeof optionGroups

const filterGroups = (match: (field: keyof ContainerModel) => boolean) =>
  (Object.keys(optionGroups) as OptionGroup[]).filter((key) => optionGroups[key].some(match))

/** 含有这些字段的分组 */
export const groupsOf = (fields: unknown[]) => filterGroups((field) => fields.includes(field))

/** 有非默认值的分组 */
export function customizedGroups(model: ContainerModel) {
  const defaults = defaultModel()
  return filterGroups((field) => {
    // 不限制时 inspect 回显 Docker 缺省的 64 MB
    if (field === 'shm_size') return ![0, 64].includes(model.shm_size)
    return JSON.stringify(model[field]) !== JSON.stringify(defaults[field])
  })
}
