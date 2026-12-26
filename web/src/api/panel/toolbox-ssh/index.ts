import { http } from '@/utils/http'

export default {
  info: (): any => http.get('/toolbox_ssh/info'),
  updatePort: (port: number): any => http.post('/toolbox_ssh/port', { port }),
  updatePasswordAuth: (enabled: boolean): any =>
    http.post('/toolbox_ssh/password_auth', { enabled }),
  updatePubkeyAuth: (enabled: boolean): any => http.post('/toolbox_ssh/pubkey_auth', { enabled }),
  updateRootLogin: (mode: string): any => http.post('/toolbox_ssh/root_login', { mode }),
  updateRootPassword: (password: string): any =>
    http.post('/toolbox_ssh/root_password', { password }),
  rootKey: (): any => http.get('/toolbox_ssh/root_key'),
  generateRootKey: (): any => http.post('/toolbox_ssh/root_key'),
}
