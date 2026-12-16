// 面板安装的运行时命令名带版本号后缀，如 go1.25
export const runtimes: Record<string, string> = {
  go: 'go',
  java: 'java',
  nodejs: 'node',
  php: 'php',
  python: 'python',
  dotnet: 'dotnet',
}

// runtime 为空时直接执行文件，须用绝对路径
export function buildCommand(type: string, runtime: string, file: string, workDir: string) {
  if (!runtime) return file

  const dir = workDir.replace(/\/+$/, '')
  const target = file.startsWith(dir + '/') ? file.slice(dir.length + 1) : file
  if (type === 'go') return `${runtime} run ${target}`
  if (type === 'java' && /\.(jar|war)$/.test(target)) return `${runtime} -jar ${target}`
  return `${runtime} ${target}`
}

// 从现有命令开头解析运行时，Go 项目未匹配时按二进制处理
export function currentRuntime(type: string, command: string) {
  const name = runtimes[type]
  if (!name) return ''

  const first = command.trim().split(/\s+/)[0] ?? ''
  if (new RegExp(`^${name}[\\d.]*$`).test(first)) return first
  return type === 'go' ? '' : name
}
