import app from '@/api/panel/app'
import { http, WEBSERVER_SLUGS } from '@/utils'

const website = {
  list: (type: string, page: number, limit: number, keyword?: string, project_id?: number): any =>
    http.Get('/website', { params: { type, page, limit, keyword, project_id } }),
  create: (data: any): any => http.Post('/website', data),
  delete: (id: number, path: boolean, db: boolean): any =>
    http.Delete(`/website/${id}`, { path, db }),
  rewrites: (): any => http.Get(`/website/rewrites`),
  defaultConfig: (): any => http.Get('/website/default_config'),
  defaultSite: (): any => http.Get('/website/default_site'),
  // id 为 0 表示面板内置默认页
  saveDefaultSite: (id: number): any => http.Post('/website/default_site', { id }),
  saveDefaultConfig: (data: any): any => http.Post('/website/default_config', data),
  config: (id: number): any => http.Get('/website/' + id),
  saveConfig: (id: number, data: any): any => http.Put(`/website/${id}`, data),
  switchType: (id: number, data: any): any => http.Post(`/website/${id}/switch_type`, data),
  updateRemark: (id: number, remark: string): any =>
    http.Post(`/website/${id}` + '/update_remark', { remark }),
  resetConfig: (id: number): any => http.Post(`/website/${id}/reset_config`),
  // project_id 为 0 时解除绑定
  updateProject: (id: number, project_id: number): any =>
    http.Post(`/website/${id}/project`, { project_id }),
  status: (id: number, status: boolean): any => http.Post(`/website/${id}/status`, { status }),
  updateExpireAt: (id: number, expire_at: string | null): any =>
    http.Post(`/website/${id}/expire_at`, { expire_at }),
  obtainCert: (id: number, dns_id?: number): any =>
    http.Post(`/website/${id}/obtain_cert`, dns_id ? { dns_id } : {}),
  statOverview: (start: string, end: string, sites?: string): any =>
    http.Get('/website/stat/overview', { params: { start, end, sites } }),
  statRealtime: (): any => http.Get('/website/stat/realtime'),
  statSites: (start: string, end: string, sites?: string): any =>
    http.Get('/website/stat/sites', { params: { start, end, sites } }),
  statSpiders: (start: string, end: string, sites?: string): any =>
    http.Get('/website/stat/spiders', { params: { start, end, sites } }),
  statClients: (start: string, end: string, sites?: string): any =>
    http.Get('/website/stat/clients', { params: { start, end, sites } }),
  statIPs: (start: string, end: string, sites?: string, page?: number, limit?: number): any =>
    http.Get('/website/stat/ips', { params: { start, end, sites, page, limit } }),
  statGeos: (
    start: string,
    end: string,
    sites?: string,
    group_by?: string,
    country?: string,
    limit?: number,
  ): any =>
    http.Get('/website/stat/geos', { params: { start, end, sites, group_by, country, limit } }),
  statURIs: (start: string, end: string, sites?: string, page?: number, limit?: number): any =>
    http.Get('/website/stat/uris', { params: { start, end, sites, page, limit } }),
  statSlowURIs: (
    start: string,
    end: string,
    sites?: string,
    threshold?: number,
    page?: number,
    limit?: number,
  ): any =>
    http.Get('/website/stat/slow_uris', { params: { start, end, sites, threshold, page, limit } }),
  statErrors: (
    start: string,
    end: string,
    sites?: string,
    status?: number,
    page?: number,
    limit?: number,
  ): any =>
    http.Get('/website/stat/errors', { params: { start, end, sites, status, page, limit } }),
  statClear: (): any => http.Post('/website/stat/clear'),
  statSetting: (): any => http.Get('/website/stat/setting'),
  saveStatSetting: (data: any): any => http.Post('/website/stat/setting', data),
}

export default website

// 未安装 Web 服务器时网站接口返回 403
export const fetchWebsites = async (): Promise<any[]> =>
  (await app.isInstalled(WEBSERVER_SLUGS)) ? (await website.list('all', 1, 10000)).items : []
