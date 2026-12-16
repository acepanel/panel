import { http } from '@/utils'

export default {
  channels: (page: number, limit: number): any =>
    http.Get('/notify/channel', { params: { page, limit } }),
  allChannels: (): any => http.Get('/notify/channel/all'),
  createChannel: (data: any): any => http.Post('/notify/channel', data),
  updateChannel: (id: number, data: any): any => http.Put(`/notify/channel/${id}`, data),
  deleteChannel: (id: number): any => http.Delete(`/notify/channel/${id}`),
  testChannel: (id: number): any => http.Post(`/notify/channel/${id}/test`),
  setting: (): any => http.Get('/notify/setting'),
  updateSetting: (data: any): any => http.Post('/notify/setting', data),
}
