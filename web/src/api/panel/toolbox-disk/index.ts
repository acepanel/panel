import { http } from '@/utils'

export default {
  list: (): any => http.Get('/toolbox_disk/list'),
  mount: (
    device: string,
    path: string,
    write_fstab: boolean = false,
    mount_option: string = '',
  ): any => http.Post('/toolbox_disk/mount', { device, path, write_fstab, mount_option }),
  umount: (path: string): any => http.Post('/toolbox_disk/umount', { path }),
  format: (device: string, fs_type: string): any =>
    http.Post('/toolbox_disk/format', { device, fs_type }),
  init: (device: string, fs_type: string): any =>
    http.Post('/toolbox_disk/init', { device, fs_type }),
  fstabList: (): any => http.Get('/toolbox_disk/fstab'),
  fstabDelete: (mount_point: string): any => http.Delete('/toolbox_disk/fstab', { mount_point }),
  lvmInfo: (): any => http.Get('/toolbox_disk/lvm'),
  createPV: (device: string): any => http.Post('/toolbox_disk/lvm/pv', { device }),
  removePV: (device: string): any => http.Delete('/toolbox_disk/lvm/pv', { device }),
  createVG: (name: string, devices: string[]): any =>
    http.Post('/toolbox_disk/lvm/vg', { name, devices }),
  removeVG: (name: string): any => http.Delete('/toolbox_disk/lvm/vg', { name }),
  createLV: (name: string, vg_name: string, size: number): any =>
    http.Post('/toolbox_disk/lvm/lv', { name, vg_name, size }),
  removeLV: (path: string): any => http.Delete('/toolbox_disk/lvm/lv', { path }),
  extendLV: (path: string, size: number, resize: boolean): any =>
    http.Post('/toolbox_disk/lvm/lv/extend', { path, size, resize }),
  smartDisks: (): any => http.Get('/toolbox_disk/smart/disks'),
  smartInfo: (device: string): any => http.Get('/toolbox_disk/smart/info', { params: { device } }),
  raidInfo: (): any => http.Get('/toolbox_disk/raid/info'),
}
