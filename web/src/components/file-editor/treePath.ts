import { dirname } from '@/utils/file'

/** path 在 rootPath 目录内 */
export const isUnder = (path: string, rootPath: string) =>
  path.startsWith(rootPath === '/' ? '/' : `${rootPath}/`)

/** 从 rootPath 的下一级到 path 的各级目录，path 即根目录时为空 */
export function directoriesTo(path: string, rootPath: string) {
  const directories: string[] = []
  for (let dir = path; dir !== rootPath; dir = dirname(dir)) directories.unshift(dir)
  return directories
}
