import app from '@/api/panel/app'
import { http, type HttpOptions, isAlertMuted } from '@/utils/http'
import { WEBSERVER_SLUGS } from '@/utils/webserver'

const website = {
  list: (type: string, page: number, limit: number, keyword?: string, project_id?: number): any =>
    http.get('/website', { params: { type, page, limit, keyword, project_id } }),
  create: (data: any, options?: HttpOptions): any => http.post('/website', data, options),
  delete: (id: number, path: boolean, db: boolean): any =>
    http.delete(`/website/${id}`, { path, db }),
  rewrites: (): any => http.get(`/website/rewrites`),
  defaultConfig: (): any => http.get('/website/default_config'),
  defaultSite: (): any => http.get('/website/default_site'),
  // id 为 0 表示面板内置默认页
  saveDefaultSite: (id: number): any => http.post('/website/default_site', { id }),
  saveDefaultConfig: (data: any): any => http.post('/website/default_config', data),
  config: (id: number): any => http.get('/website/' + id),
  saveConfig: (id: number, data: any): any => http.put(`/website/${id}`, data),
  switchType: (id: number, data: any): any => http.post(`/website/${id}/switch_type`, data),
  updateRemark: (id: number, remark: string): any =>
    http.post(`/website/${id}` + '/update_remark', { remark }),
  resetConfig: (id: number): any => http.post(`/website/${id}/reset_config`),
  // project_id 为 0 时解除绑定
  updateProject: (id: number, project_id: number): any =>
    http.post(`/website/${id}/project`, { project_id }),
  status: (id: number, status: boolean): any => http.post(`/website/${id}/status`, { status }),
  updateExpireAt: (id: number, expire_at: string | null): any =>
    http.post(`/website/${id}/expire_at`, { expire_at }),
  obtainCert: (id: number, dns_id?: number): any =>
    http.post(`/website/${id}/obtain_cert`, dns_id ? { dns_id } : {}),
  statOverview: (start: string, end: string, sites?: string): any =>
    http.get('/website/stat/overview', { params: { start, end, sites } }),
  statRealtime: (): any => http.get('/website/stat/realtime'),
  statSites: (start: string, end: string, sites?: string): any =>
    http.get('/website/stat/sites', { params: { start, end, sites } }),
  statSpiders: (start: string, end: string, sites?: string): any =>
    http.get('/website/stat/spiders', { params: { start, end, sites } }),
  statClients: (start: string, end: string, sites?: string): any =>
    http.get('/website/stat/clients', { params: { start, end, sites } }),
  statIPs: (start: string, end: string, sites?: string, page?: number, limit?: number): any =>
    http.get('/website/stat/ips', { params: { start, end, sites, page, limit } }),
  statGeos: (
    start: string,
    end: string,
    sites?: string,
    group_by?: string,
    country?: string,
    limit?: number,
  ): any =>
    http.get('/website/stat/geos', { params: { start, end, sites, group_by, country, limit } }),
  statURIs: (start: string, end: string, sites?: string, page?: number, limit?: number): any =>
    http.get('/website/stat/uris', { params: { start, end, sites, page, limit } }),
  statSlowURIs: (
    start: string,
    end: string,
    sites?: string,
    threshold?: number,
    page?: number,
    limit?: number,
  ): any =>
    http.get('/website/stat/slow_uris', { params: { start, end, sites, threshold, page, limit } }),
  statErrors: (
    start: string,
    end: string,
    sites?: string,
    status?: number,
    page?: number,
    limit?: number,
  ): any =>
    http.get('/website/stat/errors', { params: { start, end, sites, status, page, limit } }),
  statClear: (): any => http.post('/website/stat/clear'),
  statSetting: (): any => http.get('/website/stat/setting'),
  saveStatSetting: (data: any): any => http.post('/website/stat/setting', data),
}

export default website

// 未安装 Web 服务器时网站接口返回 403
export const fetchWebsites = async (): Promise<any[]> => {
  const noAlert = isAlertMuted()
  if (!(await app.isInstalled(WEBSERVER_SLUGS))) return []
  const params = { type: 'all', page: 1, limit: 10000 }
  return (await http.get('/website', { params, noAlert })).items
}
