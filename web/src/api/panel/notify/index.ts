import { http } from '@/utils/http'

export default {
  channels: (page: number, limit: number): any =>
    http.get('/notify/channel', { params: { page, limit } }),
  allChannels: (): any => http.get('/notify/channel/all'),
  createChannel: (data: any): any => http.post('/notify/channel', data),
  updateChannel: (id: number, data: any): any => http.put(`/notify/channel/${id}`, data),
  deleteChannel: (id: number): any => http.delete(`/notify/channel/${id}`),
  testChannel: (id: number): any => http.post(`/notify/channel/${id}/test`),
  setting: (): any => http.get('/notify/setting'),
  updateSetting: (data: any): any => http.post('/notify/setting', data),
}
