import { http } from '@/utils'

export default {
  // 公钥与一次性随机数
  key: (): any => http.Get('/user/key'),
  captcha: (): any => http.Get('/user/captcha'),
  login: (
    username: string,
    password: string,
    pass_code: string,
    safe_login: boolean,
    captcha_id: string,
    captcha_code: string,
  ): any =>
    http.Post('/user/login', {
      username,
      password,
      pass_code,
      safe_login,
      captcha_id,
      captcha_code,
    }),
  logout: (): any => http.Post('/user/logout'),
  isLogin: (): any => http.Get('/user/is_login'),
  isTwoFA: (username: string): any => http.Get('/user/is_2fa', { params: { username } }),
  info: (config = {}): any => http.Get('/user/info', config),
  list: (page: number, limit: number): any => http.Get(`/users`, { params: { page, limit } }),
  create: (username: string, password: string, email: string): any =>
    http.Post('/users', { username, password, email }),
  delete: (id: number): any => http.Delete(`/users/${id}`),
  updateUsername: (id: number, username: string): any =>
    http.Post(`/users/${id}/username`, { username }),
  updateEmail: (id: number, email: string): any => http.Post(`/users/${id}/email`, { email }),
  updatePassword: (id: number, password: string): any =>
    http.Post(`/users/${id}/password`, { password }),
  generateTwoFA: (id: number): any => http.Get(`/users/${id}/2fa`),
  updateTwoFA: (id: number, code: string, secret: string): any =>
    http.Post(`/users/${id}/2fa`, { code, secret }),

  tokenList: (user_id: number, page: number, limit: number): any =>
    http.Get(`/user_tokens`, { params: { user_id, page, limit } }),
  tokenCreate: (user_id: number, ips: string[], expired_at: number): any =>
    http.Post('/user_tokens', { user_id, ips, expired_at }),
  tokenDelete: (id: number): any => http.Delete(`/user_tokens/${id}`),
  tokenUpdate: (id: number, ips: string[], expired_at: number): any =>
    http.Put(`/user_tokens/${id}`, { ips, expired_at }),
  passkeyEnabled: (): any => http.Get('/user/passkey/enabled'),
  passkeySupported: (): any => http.Get('/user_passkeys/supported'),
  passkeyBeginRegister: (name: string): any => http.Post('/user/passkey/register', { name }),
  passkeyFinishRegister: (credential: any, name: string): any =>
    http.Put(`/user/passkey/register?name=${encodeURIComponent(name)}`, credential),
  passkeyBeginLogin: (): any => http.Post('/user/passkey/login'),
  passkeyFinishLogin: (assertion: any): any => http.Put('/user/passkey/login', assertion),
  passkeyList: (user_id: number): any => http.Get('/user_passkeys', { params: { user_id } }),
  passkeyDelete: (id: number, user_id: number): any =>
    http.Delete(`/user_passkeys/${id}`, undefined, { params: { user_id } }),
}
