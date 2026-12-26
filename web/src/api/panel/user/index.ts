import { http, type HttpOptions } from '@/utils/http'

export default {
  // 公钥与一次性随机数
  key: (): any => http.get('/user/key'),
  captcha: (): any => http.get('/user/captcha'),
  login: (
    username: string,
    password: string,
    pass_code: string,
    safe_login: boolean,
    captcha_id: string,
    captcha_code: string,
  ): any =>
    http.post('/user/login', {
      username,
      password,
      pass_code,
      safe_login,
      captcha_id,
      captcha_code,
    }),
  logout: (): any => http.post('/user/logout'),
  isLogin: (): any => http.get('/user/is_login'),
  isTwoFA: (username: string, options?: HttpOptions): any =>
    http.get('/user/is_2fa', { params: { username }, ...options }),
  info: (options?: HttpOptions): any => http.get('/user/info', options),
  list: (page: number, limit: number): any => http.get(`/users`, { params: { page, limit } }),
  create: (username: string, password: string, email: string): any =>
    http.post('/users', { username, password, email }),
  delete: (id: number): any => http.delete(`/users/${id}`),
  updateUsername: (id: number, username: string): any =>
    http.post(`/users/${id}/username`, { username }),
  updateEmail: (id: number, email: string): any => http.post(`/users/${id}/email`, { email }),
  updatePassword: (id: number, password: string): any =>
    http.post(`/users/${id}/password`, { password }),
  generateTwoFA: (id: number): any => http.get(`/users/${id}/2fa`),
  updateTwoFA: (id: number, code: string, secret: string): any =>
    http.post(`/users/${id}/2fa`, { code, secret }),

  tokenList: (user_id: number, page: number, limit: number): any =>
    http.get(`/user_tokens`, { params: { user_id, page, limit } }),
  tokenCreate: (user_id: number, ips: string[], expired_at: number): any =>
    http.post('/user_tokens', { user_id, ips, expired_at }),
  tokenDelete: (id: number): any => http.delete(`/user_tokens/${id}`),
  tokenUpdate: (id: number, ips: string[], expired_at: number): any =>
    http.put(`/user_tokens/${id}`, { ips, expired_at }),
  passkeyEnabled: (): any => http.get('/user/passkey/enabled'),
  passkeySupported: (): any => http.get('/user_passkeys/supported'),
  passkeyBeginRegister: (name: string): any => http.post('/user/passkey/register', { name }),
  passkeyFinishRegister: (credential: any, name: string): any =>
    http.put(`/user/passkey/register?name=${encodeURIComponent(name)}`, credential),
  passkeyBeginLogin: (): any => http.post('/user/passkey/login'),
  passkeyFinishLogin: (assertion: any): any => http.put('/user/passkey/login', assertion),
  passkeyList: (user_id: number): any => http.get('/user_passkeys', { params: { user_id } }),
  passkeyDelete: (id: number, user_id: number): any =>
    http.delete(`/user_passkeys/${id}`, undefined, { params: { user_id } }),
}
