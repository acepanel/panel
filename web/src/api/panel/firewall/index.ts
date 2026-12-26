import { http } from '@/utils/http'

export default {
  status: (): any => http.get('/firewall/status'),
  updateStatus: (status: boolean): any => http.post('/firewall/status', { status }),
  // 容器端口管控的开关状态
  containerPorts: (): any => http.get('/firewall/container_port'),
  updateContainerPorts: (status: boolean): any => http.post('/firewall/container_port', { status }),
  rules: (page: number, limit: number): any =>
    http.get('/firewall/rule', { params: { page, limit } }),
  createRule: (rule: any): any => http.post('/firewall/rule', rule),
  updateRuleStrategy: (rule: any, strategy: string): any =>
    http.put('/firewall/rule', { ...rule, new_strategy: strategy }),
  deleteRule: (rule: any): any => http.delete('/firewall/rule', rule),
  ipRules: (page: number, limit: number): any =>
    http.get('/firewall/ip_rule', { params: { page, limit } }),
  createIpRule: (rule: any): any => http.post('/firewall/ip_rule', rule),
  deleteIpRule: (rule: any): any => http.delete('/firewall/ip_rule', rule),
  forwards: (page: number, limit: number): any =>
    http.get('/firewall/forward', { params: { page, limit } }),
  createForward: (rule: any): any => http.post('/firewall/forward', rule),
  deleteForward: (rule: any): any => http.delete('/firewall/forward', rule),
  subscriptions: (page: number, limit: number): any =>
    http.get('/firewall/subscription', { params: { page, limit } }),
  createSubscription: (subscription: any): any => http.post('/firewall/subscription', subscription),
  updateSubscription: (id: number, subscription: any): any =>
    http.put(`/firewall/subscription/${id}`, subscription),
  deleteSubscription: (id: number): any => http.delete(`/firewall/subscription/${id}`),
  refreshSubscription: (id: number): any => http.post(`/firewall/subscription/${id}/refresh`),
  portUsage: (port: number, protocol: string): any =>
    http.get('/firewall/rule/port_usage', { params: { port, protocol } }),
  ruleExportUrl: '/api/firewall/rule/export',
  importRules: (formData: FormData): any => http.post('/firewall/rule/import', formData),
  scanSetting: (): any => http.get('/firewall/scan/setting'),
  updateScanSetting: (setting: any): any => http.post('/firewall/scan/setting', setting),
  scanInterfaces: (): any => http.get('/firewall/scan/interfaces'),
  scanSummary: (start: string, end: string): any =>
    http.get('/firewall/scan/summary', { params: { start, end } }),
  scanTrend: (start: string, end: string): any =>
    http.get('/firewall/scan/trend', { params: { start, end } }),
  scanTopIPs: (start: string, end: string, limit: number): any =>
    http.get('/firewall/scan/top_ips', { params: { start, end, limit } }),
  scanTopPorts: (start: string, end: string, limit: number): any =>
    http.get('/firewall/scan/top_ports', { params: { start, end, limit } }),
  scanEvents: (
    start: string,
    end: string,
    page: number,
    limit: number,
    sourceIP?: string,
    port?: number,
    location?: string,
  ): any =>
    http.get('/firewall/scan/events', {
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
  scanClear: (): any => http.post('/firewall/scan/clear'),
  scanBlocks: (page: number, limit: number, ip?: string): any =>
    http.get('/firewall/scan/blocks', {
      params: {
        page,
        limit,
        ip: ip || undefined,
      },
    }),
  scanUnblock: (ips: string[]): any => http.delete('/firewall/scan/blocks', { ips }),
  scanClearBlocks: (): any => http.post('/firewall/scan/blocks/clear'),
}
