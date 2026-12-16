import { http } from '@/utils'

export default {
  info: (): any => http.Get('/toolbox_ssh/info'),
  updatePort: (port: number): any => http.Post('/toolbox_ssh/port', { port }),
  updatePasswordAuth: (enabled: boolean): any =>
    http.Post('/toolbox_ssh/password_auth', { enabled }),
  updatePubkeyAuth: (enabled: boolean): any => http.Post('/toolbox_ssh/pubkey_auth', { enabled }),
  updateRootLogin: (mode: string): any => http.Post('/toolbox_ssh/root_login', { mode }),
  updateRootPassword: (password: string): any =>
    http.Post('/toolbox_ssh/root_password', { password }),
  rootKey: (): any => http.Get('/toolbox_ssh/root_key'),
  generateRootKey: (): any => http.Post('/toolbox_ssh/root_key'),
}
