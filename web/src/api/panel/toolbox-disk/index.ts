import { http } from '@/utils/http'

export default {
  list: (): any => http.get('/toolbox_disk/list'),
  mount: (
    device: string,
    path: string,
    write_fstab: boolean = false,
    mount_option: string = '',
  ): any => http.post('/toolbox_disk/mount', { device, path, write_fstab, mount_option }),
  umount: (path: string): any => http.post('/toolbox_disk/umount', { path }),
  format: (device: string, fs_type: string): any =>
    http.post('/toolbox_disk/format', { device, fs_type }),
  init: (device: string, fs_type: string): any =>
    http.post('/toolbox_disk/init', { device, fs_type }),
  fstabList: (): any => http.get('/toolbox_disk/fstab'),
  fstabCreate: (data: any): any => http.post('/toolbox_disk/fstab', data),
  fstabUpdate: (data: any): any => http.put('/toolbox_disk/fstab', data),
  fstabDelete: (device: string, mount_point: string): any =>
    http.delete('/toolbox_disk/fstab', { device, mount_point }),
  lvmInfo: (): any => http.get('/toolbox_disk/lvm'),
  createPV: (device: string): any => http.post('/toolbox_disk/lvm/pv', { device }),
  removePV: (device: string): any => http.delete('/toolbox_disk/lvm/pv', { device }),
  createVG: (name: string, devices: string[]): any =>
    http.post('/toolbox_disk/lvm/vg', { name, devices }),
  removeVG: (name: string): any => http.delete('/toolbox_disk/lvm/vg', { name }),
  createLV: (name: string, vg_name: string, size: number): any =>
    http.post('/toolbox_disk/lvm/lv', { name, vg_name, size }),
  removeLV: (path: string): any => http.delete('/toolbox_disk/lvm/lv', { path }),
  extendLV: (path: string, size: number, resize: boolean): any =>
    http.post('/toolbox_disk/lvm/lv/extend', { path, size, resize }),
  smartDisks: (): any => http.get('/toolbox_disk/smart/disks'),
  smartInfo: (device: string): any => http.get('/toolbox_disk/smart/info', { params: { device } }),
  raidInfo: (): any => http.get('/toolbox_disk/raid/info'),
}
