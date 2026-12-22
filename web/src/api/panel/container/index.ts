import { http } from '@/utils'

export default {
  containerList: (page: number, limit: number, keyword?: string): any =>
    http.Get('/container/container', { params: { page, limit, keyword } }),
  containerInspect: (id: string): any => http.Get(`/container/container/${id}`),
  containerCreate: (config: any): any => http.Post('/container/container', config),
  // 删除后重建容器
  containerUpdate: (id: string, config: any): any => http.Put(`/container/container/${id}`, config),
  containerRemove: (id: string): any => http.Delete(`/container/container/${id}`),
  containerStart: (id: string): any => http.Post(`/container/container/${id}/start`),
  containerStop: (id: string): any => http.Post(`/container/container/${id}/stop`),
  containerRestart: (id: string): any => http.Post(`/container/container/${id}/restart`),
  containerPause: (id: string): any => http.Post(`/container/container/${id}/pause`),
  containerUnpause: (id: string): any => http.Post(`/container/container/${id}/unpause`),
  containerKill: (id: string): any => http.Post(`/container/container/${id}/kill`),
  containerRename: (id: string, name: string): any =>
    http.Post(`/container/container/${id}/rename`, { name }),
  containerPrune: (): any => http.Post(`/container/container/prune`),
  composeList: (page: number, limit: number): any =>
    http.Get('/container/compose', { params: { page, limit } }),
  composeGet: (name: string): any => http.Get(`/container/compose/${name}`),
  composeContainers: (name: string): any => http.Get(`/container/compose/${name}/containers`),
  composeCreate: (config: any): any => http.Post('/container/compose', config),
  composeUpdate: (name: string, config: any): any => http.Put(`/container/compose/${name}`, config),
  composeRemove: (name: string): any => http.Delete(`/container/compose/${name}`),
  composeDown: (name: string): any => http.Post(`/container/compose/${name}/down`),
  networkList: (page: number, limit: number): any =>
    http.Get(`/container/network`, { params: { page, limit } }),
  networkCreate: (config: any): any => http.Post(`/container/network`, config),
  networkRemove: (id: string): any => http.Delete(`/container/network/${id}`),
  networkPrune: (): any => http.Post(`/container/network/prune`),
  imageList: (page: number, limit: number): any =>
    http.Get(`/container/image`, { params: { page, limit } }),
  imageExist: (name: string): any => http.Get(`/container/image/exist`, { params: { name } }),
  imagePull: (config: any): any => http.Post(`/container/image`, config),
  // path 为保存目录，留空时用备份目录
  imageExport: (id: string, path: string): any =>
    http.Post(`/container/image/${id}/export`, { path }),
  imageImport: (path: string): any => http.Post(`/container/image/import`, { path }),
  imageRemove: (id: string): any => http.Delete(`/container/image/${id}`),
  imagePrune: (): any => http.Post(`/container/image/prune`),
  volumeList: (page: number, limit: number): any =>
    http.Get(`/container/volume`, { params: { page, limit } }),
  volumeCreate: (config: any): any => http.Post(`/container/volume`, config),
  volumeRemove: (id: string): any => http.Delete(`/container/volume/${id}`),
  volumePrune: (): any => http.Post(`/container/volume/prune`),
}
