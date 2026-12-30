import { http } from '@/utils/http'

export type RootKeyType = 'ecdsa' | 'ed25519' | 'rsa' | 'mldsa44-ed25519' | 'mldsa87-p384'

export default {
  info: (): any => http.get('/toolbox_ssh/info'),
  updatePort: (port: number): any => http.post('/toolbox_ssh/port', { port }),
  updatePasswordAuth: (enabled: boolean): any =>
    http.post('/toolbox_ssh/password_auth', { enabled }),
  updatePubkeyAuth: (enabled: boolean): any => http.post('/toolbox_ssh/pubkey_auth', { enabled }),
  updateRootLogin: (mode: string): any => http.post('/toolbox_ssh/root_login', { mode }),
  updateRootPassword: (password: string): any =>
    http.post('/toolbox_ssh/root_password', { password }),
  rootKey: (key_type: RootKeyType) =>
    http.get<string>('/toolbox_ssh/root_key', { params: { key_type } }),
  generateRootKey: (key_type: RootKeyType, overwrite: boolean) =>
    http.post<string>('/toolbox_ssh/root_key', { key_type, overwrite }),
}
