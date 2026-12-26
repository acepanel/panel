import { http } from '@/utils/http'

export default {
  pingStatus: (): any => http.get('/safe/ping'),
  updatePingStatus: (status: boolean): any => http.post('/safe/ping', { status }),
}
