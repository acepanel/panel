import { http } from '@/utils/http'

export interface ServerConnection {
  host: string
  port: number
  tls: boolean
  tls_skip_verify: boolean
  username: string
  password: string
  remark: string
}

export default {
  list: (page: number, limit: number, type?: string, keyword?: string) =>
    http.get(`/database`, { params: { page, limit, type, keyword } }),
  create: (data: any) => http.post(`/database`, data),
  delete: (server_id: number, name: string) => http.delete(`/database`, { server_id, name }),
  // 仅 PostgreSQL
  owner: (server_id: number, name: string, owner: string) =>
    http.post(`/database/owner`, { server_id, name, owner }),
  comment: (server_id: number, name: string, comment: string) =>
    http.post(`/database/comment`, { server_id, name, comment }),
  serverList: (page: number, limit: number) =>
    http.get('/database_server', { params: { page, limit } }),
  serverCreate: (data: ServerConnection & { name: string; type: string }) =>
    http.post('/database_server', data),
  // 失败原因在行内展示
  serverStatus: (id: number) => http.get(`/database_server/${id}/status`, { noAlert: true }),
  serverUpdate: (id: number, data: ServerConnection) => http.put(`/database_server/${id}`, data),
  serverDelete: (id: number) => http.delete(`/database_server/${id}`),
  serverSync: (id: number) => http.post(`/database_server/${id}/sync`),
  serverRemark: (id: number, remark: string) =>
    http.put(`/database_server/${id}/remark`, { remark }),
  userList: (page: number, limit: number) =>
    http.get('/database_user', { params: { page, limit } }),
  userCreate: (data: any) => http.post('/database_user', data),
  userGet: (id: number) => http.get(`/database_user/${id}`),
  // 密码留空不改，grant 和 revoke 按增量处理
  userUpdate: (
    id: number,
    data: { password: string; grant: string[]; revoke: string[]; remark: string },
  ) => http.put(`/database_user/${id}`, data),
  userDelete: (id: number) => http.delete(`/database_user/${id}`),
  userRemark: (id: number, remark: string) => http.put(`/database_user/${id}/remark`, { remark }),
  // 以下读取失败的原因显示在内容区
  redisDatabaseCount: (server_id: number) =>
    http.get('/database_redis/databases', { params: { server_id }, noAlert: true }),
  redisData: (server_id: number, db: number, page: number, limit: number, search?: string) =>
    http.get('/database_redis/data', {
      params: { server_id, db, page, limit, search },
      noAlert: true,
    }),
  redisKeyGet: (server_id: number, db: number, key: string) =>
    http.get('/database_redis/key', { params: { server_id, db, key }, noAlert: true }),
  redisKeySet: (data: any) => http.post('/database_redis/key', data),
  redisKeyDelete: (server_id: number, db: number, key: string) =>
    http.delete('/database_redis/key', { server_id, db, key }),
  redisKeyTTL: (server_id: number, db: number, key: string, ttl: number) =>
    http.post('/database_redis/key/ttl', { server_id, db, key, ttl }),
  redisKeyRename: (server_id: number, db: number, old_key: string, new_key: string) =>
    http.post('/database_redis/key/rename', { server_id, db, old_key, new_key }),
  redisClear: (server_id: number, db: number) =>
    http.post('/database_redis/clear', { server_id, db }),
  esIndices: (server_id: number) =>
    http.get('/database_elasticsearch/indices', { params: { server_id }, noAlert: true }),
  esIndexCreate: (server_id: number, name: string) =>
    http.post('/database_elasticsearch/index', { server_id, name }),
  esIndexDelete: (server_id: number, name: string) =>
    http.delete('/database_elasticsearch/index', { server_id, name }),
  esData: (server_id: number, index: string, page: number, limit: number, search?: string) =>
    http.get('/database_elasticsearch/data', {
      params: { server_id, index, page, limit, search },
      noAlert: true,
    }),
  esDocumentGet: (server_id: number, index: string, id: string) =>
    http.get('/database_elasticsearch/document', {
      params: { server_id, index, id },
      noAlert: true,
    }),
  esDocumentSet: (data: any) => http.post('/database_elasticsearch/document', data),
  esDocumentDelete: (server_id: number, index: string, id: string) =>
    http.delete('/database_elasticsearch/document', { server_id, index, id }),
}
