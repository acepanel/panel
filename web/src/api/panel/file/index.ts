import { http } from '@/utils'

export default {
  create: (path: string, dir: boolean): any => http.Post('/file/create', { path, dir }),
  content: (path: string, encoding?: string): any =>
    http.Get('/file/content', { params: { path, encoding } }),
  // 从末尾反向分页，文件翻页时回传首屏的 size 作为锚点
  tail: (params: {
    path?: string
    service?: string
    container?: string
    offset?: number
    limit: number
    cursor?: string
    size?: number
  }): any => http.Get('/file/tail', { params }),
  save: (path: string, content: string, encoding?: string): any =>
    http.Post('/file/save', { path, content, encoding }),
  truncate: (path: string): any => http.Post('/file/truncate', { path }),
  delete: (path: string): any => http.Post('/file/delete', { path }),
  // 失败由上传队列在行内展示
  upload: (formData: FormData): any =>
    http.Post('/file/upload', formData, { meta: { noAlert: true } }),
  exist: (paths: string[]): any => http.Post('/file/exist', paths),
  move: (paths: any[]): any => http.Post('/file/move', paths),
  copy: (paths: any[]): any => http.Post('/file/copy', paths),
  remoteDownload: (path: string, url: string): any =>
    http.Post('/file/remote_download', { path, url }),
  info: (path: string): any => http.Get('/file/info', { params: { path } }),
  size: (path: string): any => http.Get('/file/size', { params: { path } }),
  permission: (path: string, mode: string, owner: string, group: string, recursive: boolean): any =>
    http.Post('/file/permission', { path, mode, owner, group, recursive }),
  compress: (dir: string, paths: string[], file: string): any =>
    http.Post('/file/compress', { dir, paths, file }),
  unCompress: (file: string, path: string, setPermission = false): any =>
    http.Post('/file/un_compress', { file, path, set_permission: setPermission }),
  list: (
    path: string,
    keyword: string,
    sub: boolean,
    sort: string,
    page: number,
    limit: number,
    exclude_hidden = false,
  ): any =>
    http.Get('/file/list', { params: { path, keyword, sub, sort, page, limit, exclude_hidden } }),
  chunkStart: (data: {
    path: string
    file_name: string
    file_hash: string
    chunk_count: number
    chunk_size: number
    force?: boolean
  }): any => http.Post('/file/chunk/start', data, { meta: { noAlert: true } }),
  chunkUpload: (formData: FormData): any =>
    http.Post('/file/chunk/upload', formData, { meta: { noAlert: true } }),
  chunkFinish: (data: {
    path: string
    file_name: string
    file_hash: string
    chunk_count: number
    force?: boolean
  }): any => http.Post('/file/chunk/finish', data, { meta: { noAlert: true } }),
  chunkCancel: (data: { path: string; file_name: string; file_hash: string }): any =>
    http.Post('/file/chunk/cancel', data, { meta: { noAlert: true } }),
  favoriteList: (): any => http.Get('/file_favorite'),
  favoriteCreate: (path: string, remark = ''): any => http.Post('/file_favorite', { path, remark }),
  favoriteUpdate: (id: number, remark: string): any => http.Put(`/file_favorite/${id}`, { remark }),
  favoriteDelete: (id: number): any => http.Delete(`/file_favorite/${id}`),
  favoriteOrder: (ids: number[]): any => http.Post('/file_favorite/order', { ids }),
  shareList: (): any => http.Get('/file_share'),
  shareCreate: (path: string, maxDownloads: number, expireHours: number): any =>
    http.Post('/file_share', { path, max_downloads: maxDownloads, expire_hours: expireHours }),
  shareDelete: (id: number): any => http.Delete(`/file_share/${id}`),
}
