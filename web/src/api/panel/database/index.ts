import { http } from '@/utils'

export default {
  list: (page: number, limit: number, type?: string, keyword?: string) =>
    http.Get(`/database`, { params: { page, limit, type, keyword } }),
  create: (data: any) => http.Post(`/database`, data),
  delete: (server_id: number, name: string) => http.Delete(`/database`, { server_id, name }),
  // 仅 PostgreSQL
  owner: (server_id: number, name: string, owner: string) =>
    http.Post(`/database/owner`, { server_id, name, owner }),
  comment: (server_id: number, name: string, comment: string) =>
    http.Post(`/database/comment`, { server_id, name, comment }),
  serverList: (page: number, limit: number) =>
    http.Get('/database_server', { params: { page, limit } }),
  serverCreate: (data: any) => http.Post('/database_server', data),
  // 失败原因在行内展示，不共享在途请求以免拿到旧结果
  serverStatus: (id: number) =>
    http.Get(`/database_server/${id}/status`, { meta: { noAlert: true }, shareRequest: false }),
  serverUpdate: (id: number, data: any) => http.Put(`/database_server/${id}`, data),
  serverDelete: (id: number) => http.Delete(`/database_server/${id}`),
  serverSync: (id: number) => http.Post(`/database_server/${id}/sync`),
  serverRemark: (id: number, remark: string) =>
    http.Put(`/database_server/${id}/remark`, { remark }),
  userList: (page: number, limit: number) =>
    http.Get('/database_user', { params: { page, limit } }),
  userCreate: (data: any) => http.Post('/database_user', data),
  userGet: (id: number) => http.Get(`/database_user/${id}`),
  // 密码留空不改，grant 和 revoke 按增量处理
  userUpdate: (
    id: number,
    data: { password: string; grant: string[]; revoke: string[]; remark: string },
  ) => http.Put(`/database_user/${id}`, data),
  userDelete: (id: number) => http.Delete(`/database_user/${id}`),
  userRemark: (id: number, remark: string) => http.Put(`/database_user/${id}/remark`, { remark }),
  // 返回数据库数量
  redisDatabases: (server_id: number) =>
    http.Get('/database_redis/databases', { params: { server_id } }),
  redisData: (server_id: number, db: number, page: number, limit: number, search?: string) =>
    http.Get('/database_redis/data', { params: { server_id, db, page, limit, search } }),
  redisKeyGet: (server_id: number, db: number, key: string) =>
    http.Get('/database_redis/key', { params: { server_id, db, key } }),
  redisKeySet: (data: any) => http.Post('/database_redis/key', data),
  redisKeyDelete: (server_id: number, db: number, key: string) =>
    http.Delete('/database_redis/key', { server_id, db, key }),
  redisKeyTTL: (server_id: number, db: number, key: string, ttl: number) =>
    http.Post('/database_redis/key/ttl', { server_id, db, key, ttl }),
  redisKeyRename: (server_id: number, db: number, old_key: string, new_key: string) =>
    http.Post('/database_redis/key/rename', { server_id, db, old_key, new_key }),
  redisClear: (server_id: number, db: number) =>
    http.Post('/database_redis/clear', { server_id, db }),
  esIndices: (server_id: number) =>
    http.Get('/database_elasticsearch/indices', { params: { server_id } }),
  esIndexCreate: (server_id: number, name: string) =>
    http.Post('/database_elasticsearch/index', { server_id, name }),
  esIndexDelete: (server_id: number, name: string) =>
    http.Delete('/database_elasticsearch/index', { server_id, name }),
  esData: (server_id: number, index: string, page: number, limit: number, search?: string) =>
    http.Get('/database_elasticsearch/data', { params: { server_id, index, page, limit, search } }),
  esDocumentGet: (server_id: number, index: string, id: string) =>
    http.Get('/database_elasticsearch/document', { params: { server_id, index, id } }),
  esDocumentSet: (data: any) => http.Post('/database_elasticsearch/document', data),
  esDocumentDelete: (server_id: number, index: string, id: string) =>
    http.Delete('/database_elasticsearch/document', { server_id, index, id }),
}
