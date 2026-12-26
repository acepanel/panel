import { joinPath } from '@/utils/file'

// 面板安装的运行时命令名带版本号后缀，如 go1.25
export const runtimes: Record<string, string> = {
  go: 'go',
  java: 'java',
  nodejs: 'node',
  php: 'php',
  python: 'python',
  dotnet: 'dotnet',
}

// 预设命令接在运行时命令名之后
export const frameworks: Record<string, { label: string; value: string; command: string }[]> = {
  java: [
    { label: 'Spring Boot (JAR)', value: 'spring-boot-jar', command: '-jar app.jar' },
    { label: 'Spring Boot (WAR)', value: 'spring-boot-war', command: '-jar app.war' },
    { label: 'Quarkus', value: 'quarkus', command: '-jar quarkus-run.jar' },
    { label: 'Micronaut', value: 'micronaut', command: '-jar app.jar' },
    { label: 'Vert.x', value: 'vertx', command: '-jar app.jar' },
    { label: 'Dropwizard', value: 'dropwizard', command: 'server config.yml' },
  ],
  nodejs: [
    { label: 'Express', value: 'express', command: 'app.js' },
    { label: 'Koa', value: 'koa', command: 'app.js' },
    { label: 'Fastify', value: 'fastify', command: 'app.js' },
    { label: 'NestJS', value: 'nestjs', command: 'dist/main.js' },
    { label: 'Next.js', value: 'nextjs', command: 'node_modules/.bin/next start' },
    { label: 'Nuxt.js', value: 'nuxtjs', command: 'node_modules/.bin/nuxt start' },
    { label: 'Hapi', value: 'hapi', command: 'server.js' },
    { label: 'AdonisJS', value: 'adonisjs', command: 'server.js' },
  ],
  php: [
    { label: 'Laravel Octane', value: 'laravel-octane', command: 'artisan octane:start' },
    { label: 'Laravel (Artisan Serve)', value: 'laravel-serve', command: 'artisan serve' },
    { label: 'ThinkPHP', value: 'thinkphp', command: 'think run' },
    { label: 'Webman', value: 'webman', command: 'start.php start' },
    { label: 'Hyperf', value: 'hyperf', command: 'bin/hyperf.php start' },
    { label: 'Swoole HTTP', value: 'swoole', command: 'server.php' },
    { label: 'RoadRunner', value: 'roadrunner', command: 'vendor/bin/rr serve' },
  ],
  python: [
    { label: 'Django', value: 'django', command: 'manage.py runserver 0.0.0.0:8000' },
    { label: 'Flask', value: 'flask', command: '-m flask run --host=0.0.0.0' },
    { label: 'FastAPI (Uvicorn)', value: 'fastapi', command: '-m uvicorn main:app --host 0.0.0.0' },
    { label: 'Tornado', value: 'tornado', command: 'app.py' },
    { label: 'Sanic', value: 'sanic', command: '-m sanic server.app --host=0.0.0.0' },
    { label: 'aiohttp', value: 'aiohttp', command: 'app.py' },
    { label: 'Gunicorn', value: 'gunicorn', command: '-m gunicorn -w 4 app:app' },
  ],
  dotnet: [
    { label: 'ASP.NET Core Web', value: 'aspnet-web', command: 'run' },
    { label: 'ASP.NET Core API', value: 'aspnet-api', command: 'run' },
    { label: 'Blazor Server', value: 'blazor-server', command: 'run' },
    { label: 'gRPC Service', value: 'grpc', command: 'run' },
    { label: 'Worker Service', value: 'worker', command: 'run' },
  ],
}

/** 与后端一致，缺少前导 / 时补上 */
export const absolutePath = (path: string) => (path.startsWith('/') ? path : `/${path}`)

/** runtime 为空时直接执行文件，须用绝对路径 */
export function buildCommand(type: string, runtime: string, file: string, workDir: string) {
  if (!runtime) return file

  const dir = workDir.replace(/\/+$/, '')
  const target = file.startsWith(dir + '/') ? file.slice(dir.length + 1) : file
  if (type === 'go') return `${runtime} run ${target}`
  if (type === 'java' && /\.(jar|war)$/.test(target)) return `${runtime} -jar ${target}`
  return `${runtime} ${target}`
}

/** 从现有命令开头解析运行时，Go 项目未匹配时按二进制处理 */
export function currentRuntime(type: string, command: string) {
  const name = runtimes[type]
  if (!name) return ''

  const first = command.trim().split(/\s+/)[0] ?? ''
  if (new RegExp(`^${name}[\\d.]*$`).test(first)) return first
  return type === 'go' ? '' : name
}

/** 创建表单中决定启动命令的字段 */
interface CommandOptions {
  name: string
  root_dir: string
  version: string | number | null
  framework: string
  /** Go 运行方式 */
  mode: string
  /** 选中的入口文件或可执行文件 */
  entry: string
}

/** 没有预设时返回空字符串，defaultDir 为项目的上级目录 */
export function generateCommand(type: string, options: CommandOptions, defaultDir: string) {
  const { name, root_dir, version, framework, mode, entry } = options
  // 未填目录时的取值与后端一致
  const dir = absolutePath(root_dir.trim() || joinPath(defaultDir, name || 'project'))
  const isBinary = type === 'go' && mode === 'binary'
  const runtime = runtimes[type] && !isBinary ? `${runtimes[type]}${version ?? ''}` : ''

  if (entry) return buildCommand(type, runtime, entry, dir)
  if (isBinary) return joinPath(dir, 'main')
  if (type === 'go') return `${runtime} run .`
  const preset = frameworks[type]?.find(({ value }) => value === framework)
  return preset ? `${runtime} ${preset.command}` : ''
}
