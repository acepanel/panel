import mitt from 'mitt'

export type BusEvents = {
  /** 在编辑窗口打开文件 */
  'file:edit': string
  /** 行内新建，true 为目录 */
  'file:inline-create': boolean
  /** 删除当前标签页的选中项 */
  'file:delete': undefined
}

export const bus = mitt<BusEvents>()
