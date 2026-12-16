import path from 'node:path'

export function getRootPath() {
  return path.resolve(process.cwd())
}

export function getSrcPath(srcName = 'src') {
  return path.resolve(getRootPath(), srcName)
}

/** 将 env 中的布尔与数字字符串转为对应类型 */
export function convertEnv(envOptions: Record<string, any>): ViteEnv {
  const result: any = {}
  if (!envOptions) return result

  for (const envKey in envOptions) {
    let envVal = envOptions[envKey]
    if (['true', 'false'].includes(envVal)) envVal = envVal === 'true'

    if (['VITE_PORT'].includes(envKey)) envVal = +envVal

    result[envKey] = envVal
  }
  return result
}
