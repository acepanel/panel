import { http } from '@/utils/http'

export default {
  containerList: (page: number, limit: number, keyword?: string): any =>
    http.get('/container/container', { params: { page, limit, keyword } }),
  containerInspect: (id: string): any => http.get(`/container/container/${id}`),
  containerCreate: (config: any): any => http.post('/container/container', config),
  // 删除后重建容器
  containerUpdate: (id: string, config: any): any => http.put(`/container/container/${id}`, config),
  containerRemove: (id: string): any => http.delete(`/container/container/${id}`),
  containerStart: (id: string): any => http.post(`/container/container/${id}/start`),
  containerStop: (id: string): any => http.post(`/container/container/${id}/stop`),
  containerRestart: (id: string): any => http.post(`/container/container/${id}/restart`),
  containerPause: (id: string): any => http.post(`/container/container/${id}/pause`),
  containerUnpause: (id: string): any => http.post(`/container/container/${id}/unpause`),
  containerKill: (id: string): any => http.post(`/container/container/${id}/kill`),
  containerRename: (id: string, name: string): any =>
    http.post(`/container/container/${id}/rename`, { name }),
  containerPrune: (): any => http.post(`/container/container/prune`),
  composeList: (page: number, limit: number): any =>
    http.get('/container/compose', { params: { page, limit } }),
  composeGet: (name: string): any => http.get(`/container/compose/${name}`),
  composeContainers: (name: string): any => http.get(`/container/compose/${name}/containers`),
  composeCreate: (config: any): any => http.post('/container/compose', config),
  composeUpdate: (name: string, config: any): any => http.put(`/container/compose/${name}`, config),
  composeRemove: (name: string): any => http.delete(`/container/compose/${name}`),
  composeDown: (name: string): any => http.post(`/container/compose/${name}/down`),
  networkList: (page: number, limit: number): any =>
    http.get(`/container/network`, { params: { page, limit } }),
  networkCreate: (config: any): any => http.post(`/container/network`, config),
  networkRemove: (id: string): any => http.delete(`/container/network/${id}`),
  networkPrune: (): any => http.post(`/container/network/prune`),
  imageList: (page: number, limit: number): any =>
    http.get(`/container/image`, { params: { page, limit } }),
  imageExist: (name: string): any => http.get(`/container/image/exist`, { params: { name } }),
  imagePull: (config: any): any => http.post(`/container/image`, config),
  // path 为保存目录，留空时用备份目录
  imageExport: (id: string, path: string): any =>
    http.post(`/container/image/${id}/export`, { path }),
  imageImport: (path: string): any => http.post(`/container/image/import`, { path }),
  imageRemove: (id: string): any => http.delete(`/container/image/${id}`),
  imagePrune: (): any => http.post(`/container/image/prune`),
  volumeList: (page: number, limit: number): any =>
    http.get(`/container/volume`, { params: { page, limit } }),
  volumeCreate: (config: any): any => http.post(`/container/volume`, config),
  volumeRemove: (id: string): any => http.delete(`/container/volume/${id}`),
  volumePrune: (): any => http.post(`/container/volume/prune`),
}
