import { http } from '@/utils'

export default {
  status: (): any => http.Get('/firewall/status'),
  updateStatus: (status: boolean): any => http.Post('/firewall/status', { status }),
  // 容器端口管控的开关状态
  containerPorts: (): any => http.Get('/firewall/container_port'),
  updateContainerPorts: (status: boolean): any => http.Post('/firewall/container_port', { status }),
  rules: (page: number, limit: number): any =>
    http.Get('/firewall/rule', { params: { page, limit } }),
  createRule: (rule: any): any => http.Post('/firewall/rule', rule),
  updateRuleStrategy: (rule: any, strategy: string): any =>
    http.Put('/firewall/rule', { ...rule, new_strategy: strategy }),
  deleteRule: (rule: any): any => http.Delete('/firewall/rule', rule),
  ipRules: (page: number, limit: number): any =>
    http.Get('/firewall/ip_rule', { params: { page, limit } }),
  createIpRule: (rule: any): any => http.Post('/firewall/ip_rule', rule),
  deleteIpRule: (rule: any): any => http.Delete('/firewall/ip_rule', rule),
  forwards: (page: number, limit: number): any =>
    http.Get('/firewall/forward', { params: { page, limit } }),
  createForward: (rule: any): any => http.Post('/firewall/forward', rule),
  deleteForward: (rule: any): any => http.Delete('/firewall/forward', rule),
  subscriptions: (page: number, limit: number): any =>
    http.Get('/firewall/subscription', { params: { page, limit } }),
  createSubscription: (subscription: any): any => http.Post('/firewall/subscription', subscription),
  updateSubscription: (id: number, subscription: any): any =>
    http.Put(`/firewall/subscription/${id}`, subscription),
  deleteSubscription: (id: number): any => http.Delete(`/firewall/subscription/${id}`),
  refreshSubscription: (id: number): any => http.Post(`/firewall/subscription/${id}/refresh`),
  portUsage: (port: number, protocol: string): any =>
    http.Get('/firewall/rule/port_usage', { params: { port, protocol } }),
  ruleExportUrl: '/api/firewall/rule/export',
  importRules: (formData: FormData): any => http.Post('/firewall/rule/import', formData),
  scanSetting: (): any => http.Get('/firewall/scan/setting'),
  updateScanSetting: (setting: any): any => http.Post('/firewall/scan/setting', setting),
  scanInterfaces: (): any => http.Get('/firewall/scan/interfaces'),
  scanSummary: (start: string, end: string): any =>
    http.Get('/firewall/scan/summary', { params: { start, end } }),
  scanTrend: (start: string, end: string): any =>
    http.Get('/firewall/scan/trend', { params: { start, end } }),
  scanTopIPs: (start: string, end: string, limit: number): any =>
    http.Get('/firewall/scan/top_ips', { params: { start, end, limit } }),
  scanTopPorts: (start: string, end: string, limit: number): any =>
    http.Get('/firewall/scan/top_ports', { params: { start, end, limit } }),
  scanEvents: (
    start: string,
    end: string,
    page: number,
    limit: number,
    sourceIP?: string,
    port?: number,
    location?: string,
  ): any =>
    http.Get('/firewall/scan/events', {
      params: {
        start,
        end,
        page,
        limit,
        source_ip: sourceIP,
        port: port || undefined,
        location: location || undefined,
      },
    }),
  scanClear: (): any => http.Post('/firewall/scan/clear'),
  scanBlocks: (page: number, limit: number, ip?: string): any =>
    http.Get('/firewall/scan/blocks', {
      params: {
        page,
        limit,
        ip: ip || undefined,
      },
    }),
  scanUnblock: (ips: string[]): any => http.Delete('/firewall/scan/blocks', { ips }),
  scanClearBlocks: (): any => http.Post('/firewall/scan/blocks/clear'),
}
