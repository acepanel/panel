import { http, type UploadOptions } from '@/utils/http'

export default {
  create: (path: string, dir: boolean): any => http.post('/file/create', { path, dir }),
  content: (path: string, encoding?: string): any =>
    http.get('/file/content', { params: { path, encoding } }),
  // 从末尾反向分页，文件翻页时回传首屏的 size 作为锚点
  tail: (params: {
    path?: string
    service?: string
    container?: string
    offset?: number
    limit: number
    cursor?: string
    size?: number
  }): any => http.get('/file/tail', { params }),
  save: (path: string, content: string, encoding?: string): any =>
    http.post('/file/save', { path, content, encoding }),
  truncate: (path: string): any => http.post('/file/truncate', { path }),
  delete: (path: string): any => http.post('/file/delete', { path }),
  // 失败由上传队列在行内展示
  upload: (formData: FormData, options?: UploadOptions): any =>
    http.upload('/file/upload', formData, { ...options, noAlert: true }),
  exist: (paths: string[]): any => http.post('/file/exist', paths),
  move: (paths: any[]): any => http.post('/file/move', paths),
  copy: (paths: any[]): any => http.post('/file/copy', paths),
  remoteDownload: (path: string, url: string): any =>
    http.post('/file/remote_download', { path, url }),
  info: (path: string): any => http.get('/file/info', { params: { path } }),
  size: (path: string): any => http.get('/file/size', { params: { path } }),
  permission: (path: string, mode: string, owner: string, group: string, recursive: boolean): any =>
    http.post('/file/permission', { path, mode, owner, group, recursive }),
  compress: (dir: string, paths: string[], file: string): any =>
    http.post('/file/compress', { dir, paths, file }),
  unCompress: (file: string, path: string, setPermission = false): any =>
    http.post('/file/un_compress', { file, path, set_permission: setPermission }),
  list: (
    path: string,
    keyword: string,
    sub: boolean,
    sort: string,
    page: number,
    limit: number,
    exclude_hidden = false,
    signal?: AbortSignal,
  ): any =>
    http.get('/file/list', {
      params: { path, keyword, sub, sort, page, limit, exclude_hidden },
      signal,
    }),
  chunkStart: (data: {
    path: string
    file_name: string
    file_hash: string
    chunk_count: number
    chunk_size: number
    force?: boolean
  }): any => http.post('/file/chunk/start', data, { noAlert: true }),
  chunkUpload: (formData: FormData, options?: UploadOptions): any =>
    http.upload('/file/chunk/upload', formData, { ...options, noAlert: true }),
  chunkFinish: (data: {
    path: string
    file_name: string
    file_hash: string
    chunk_count: number
    force?: boolean
  }): any => http.post('/file/chunk/finish', data, { noAlert: true }),
  chunkCancel: (data: { path: string; file_name: string; file_hash: string }): any =>
    http.post('/file/chunk/cancel', data, { noAlert: true }),
  favoriteList: (): any => http.get('/file_favorite'),
  favoriteCreate: (path: string): any => http.post('/file_favorite', { path }),
  favoriteUpdate: (id: number, remark: string): any => http.put(`/file_favorite/${id}`, { remark }),
  favoriteDelete: (id: number): any => http.delete(`/file_favorite/${id}`),
  favoriteOrder: (ids: number[]): any => http.post('/file_favorite/order', { ids }),
  shareList: (): any => http.get('/file_share'),
  shareCreate: (path: string, maxDownloads: number, expireHours: number): any =>
    http.post('/file_share', { path, max_downloads: maxDownloads, expire_hours: expireHours }),
  shareDelete: (id: number): any => http.delete(`/file_share/${id}`),
}
