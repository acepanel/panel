import type { FormInstance } from 'antd'

import { generateRandomString } from '@/utils/common'
import type { DatabaseFeatures } from '@/utils/database'

export const serverLabel = ({ name, host, port }: any) => `${name} (${host}:${port})`

/** 默认选内置服务器，都不是内置时选最早添加的，接口按 id 倒序返回 */
export const defaultServer = (servers: any[]) =>
  servers.findLast((server) => server.built_in) ?? servers.at(-1)

/** 本机的服务器只允许本机登录，远程的允许任意主机 */
export const defaultHostType = (server?: any) =>
  ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(server?.host) ? 'localhost' : '%'

/** 新建账号的初始值，对应 NewAccountFields 的字段 */
export const defaultAccount = (server?: any) => ({
  username: '',
  password: generateRandomString(16),
  host_type: defaultHostType(server),
  host: '',
})

/** 提交的主机，引擎不支持时为空 */
export const accountHost = (
  features: DatabaseFeatures,
  { host_type, host }: Pick<ReturnType<typeof defaultAccount>, 'host_type' | 'host'>,
) => {
  if (!features.host) return ''
  return host_type === 'specific' ? host : host_type
}

/** 带出的值，用户手改过就不再覆盖 */
export const fillDefault = (form: FormInstance, name: string, value: string) => {
  if (!form.isFieldTouched(name)) form.setFields([{ name, value, touched: false, errors: [] }])
}

/** 只有 MySQL 账号带主机 */
export const accountName = ({ username, host }: any): string =>
  host ? `${username}@${host}` : username
