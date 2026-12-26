import {
  FileExcelOutlined,
  FileImageOutlined,
  FileMarkdownOutlined,
  FileOutlined,
  FilePdfOutlined,
  FilePptOutlined,
  FileTextOutlined,
  FileWordOutlined,
  FileZipOutlined,
  FolderFilled,
} from '@ant-design/icons'

import { FileAudioOutlined, FileCodeOutlined, FileVideoOutlined } from '@/components/custom/icons'
import type { IconType } from '@/types/icon'

const getExt = (filename: string) => {
  const dot = filename.lastIndexOf('.')
  if (dot === -1 || dot === 0) {
    return ''
  }
  return filename.slice(dot + 1)
}

const languageByPath = (path: string) => {
  const ext = getExt(path).toLowerCase()
  switch (ext) {
    case 'abap':
      return 'abap'
    case 'apex':
      return 'apex'
    case 'azcli':
      return 'azcli'
    case 'bat':
      return 'bat'
    case 'bicep':
      return 'bicep'
    case 'mligo':
      return 'cameligo'
    case 'clj':
    case 'cljs':
    case 'cljc':
      return 'clojure'
    case 'coffee':
      return 'coffee'
    case 'cpp':
    case 'cc':
    case 'cxx':
      return 'cpp'
    case 'cs':
      return 'csharp'
    case 'csp':
      return 'csp'
    case 'css':
      return 'css'
    case 'cypher':
      return 'cypher'
    case 'dart':
      return 'dart'
    case 'dockerfile':
      return 'dockerfile'
    case 'ecl':
      return 'ecl'
    case 'ex':
    case 'exs':
      return 'elixir'
    case 'flow':
      return 'flow9'
    case 'fs':
    case 'fsi':
    case 'fsx':
    case 'fsscript':
      return 'fsharp'
    case 'ftl':
      return 'freemarker2'
    case 'go':
      return 'go'
    case 'graphql':
      return 'graphql'
    case 'handlebars':
    case 'hbs':
      return 'handlebars'
    case 'hcl':
    case 'tf':
      return 'hcl'
    case 'html':
    case 'htm':
      return 'html'
    case 'ini':
    case 'conf':
      if (path.toLowerCase().includes('nginx')) {
        return 'nginx'
      }
      return 'ini'
    case 'java':
      return 'java'
    case 'js':
    case 'mjs':
    case 'cjs':
      return 'javascript'
    case 'jl':
      return 'julia'
    case 'kt':
    case 'kts':
      return 'kotlin'
    case 'less':
      return 'less'
    case 'lex':
      return 'lexon'
    case 'lua':
      return 'lua'
    case 'liquid':
      return 'liquid'
    case 'm3':
      return 'm3'
    case 'md':
      return 'markdown'
    case 'mdx':
      return 'mdx'
    case 'mips':
      return 'mips'
    case 'dax':
      return 'msdax'
    case 'm':
      return 'objective-c'
    case 'pas':
      return 'pascal'
    case 'ligo':
      return 'pascaligo'
    case 'pl':
      return 'perl'
    case 'php':
      return 'php'
    case 'pla':
      return 'pla'
    case 'dats':
    case 'sats':
    case 'hats':
      return 'postiats'
    case 'pq':
      return 'powerquery'
    case 'ps1':
    case 'psm1':
      return 'powershell'
    case 'proto':
      return 'protobuf'
    case 'pug':
    case 'jade':
      return 'pug'
    case 'py':
      return 'python'
    case 'qs':
      return 'qsharp'
    case 'r':
      return 'r'
    case 'razor':
      return 'razor'
    case 'redis':
      return 'redis'
    case 'redshift':
      return 'redshift'
    case 'rst':
      return 'restructuredtext'
    case 'rb':
      return 'ruby'
    case 'rs':
      return 'rust'
    case 'sb':
      return 'sb'
    case 'scala':
      return 'scala'
    case 'scm':
    case 'ss':
      return 'scheme'
    case 'scss':
      return 'scss'
    case 'sh':
    case 'bash':
      return 'shell'
    case 'sol':
      return 'solidity'
    case 'sophia':
      return 'sophia'
    case 'sparql':
      return 'sparql'
    case 'sql':
      return 'sql'
    case 'st':
      return 'st'
    case 'swift':
      return 'swift'
    case 'sv':
    case 'svh':
      return 'systemverilog'
    case 'tcl':
      return 'tcl'
    case 'twig':
      return 'twig'
    case 'ts':
    case 'tsx':
      return 'typescript'
    case 'typespec':
      return 'typespec'
    case 'vb':
    case 'vbs':
      return 'vb'
    case 'wgsl':
      return 'wgsl'
    case 'xml':
    case 'xsd':
    case 'xsl':
    case 'xslt':
      return 'xml'
    case 'yaml':
    case 'yml':
      return 'yaml'
    case 'json':
      return 'json'
    default:
      return 'plaintext'
  }
}

/** 控制字符以外都是合法文件名，如 libstdc++ */
const checkName = (name: string) => /^\P{Cc}+$/u.test(name)

const checkPath = (path: string) => {
  return /^(?!\/)(?!.*\/$)(?!.*\/\/).*$/.test(path)
}

const getFilename = (path: string) => {
  const parts = path.split('/')
  return parts.pop()!
}

const isCompress = (name: string) => {
  const ext = getExt(name).toLowerCase()
  return ['zip', 'bz2', 'tar', 'gz', 'tgz', 'xz', 'zst', '7z'].includes(ext)
}

const isImage = (name: string) => {
  const ext = getExt(name).toLowerCase()
  return [
    'png',
    'jpg',
    'jpeg',
    'gif',
    'bmp',
    'ico',
    'svg',
    'webp',
    'avif',
    'tiff',
    'heif',
    'heic',
    'jxl',
  ].includes(ext)
}

const extIcons: [IconType, string[]][] = [
  [FileZipOutlined, ['rar']],
  [FileWordOutlined, ['doc', 'docx']],
  [FileExcelOutlined, ['xls', 'xlsx']],
  [FilePptOutlined, ['ppt', 'pptx']],
  [FilePdfOutlined, ['pdf']],
  [FileMarkdownOutlined, ['md']],
  [FileTextOutlined, ['txt', 'log', 'conf', 'ini', 'yaml', 'yml']],
  [FileVideoOutlined, ['mp4', 'avi', 'mkv', 'rmvb', 'mov']],
  [FileAudioOutlined, ['mp3', 'flac', 'wav', 'ape', 'ogg']],
  [
    FileCodeOutlined,
    [
      'html',
      'htm',
      'xml',
      'json',
      'js',
      'ts',
      'jsx',
      'tsx',
      'vue',
      'css',
      'php',
      'java',
      'py',
      'go',
      'rb',
      'sh',
      'sql',
    ],
  ],
]

const getFileIcon = (name: string, dir = false): { icon: IconType; color: string } => {
  if (dir) return { icon: FolderFilled, color: 'text-amber-500' }

  const color = 'text-text-tertiary'
  if (isImage(name)) return { icon: FileImageOutlined, color }
  if (isCompress(name)) return { icon: FileZipOutlined, color }

  const ext = getExt(name).toLowerCase()
  return { icon: extIcons.find(([, exts]) => exts.includes(ext))?.[0] ?? FileOutlined, color }
}

const formatPercent = (num: any) => {
  num = Number(num)
  return Number(num.toFixed(2))
}

const formatSpeed = (bytesPerSecond: number) => `${formatBytes(bytesPerSecond)}/s`

const byteUnits = ['B', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB']

const formatBytes = (size: any) => {
  size = Number(size)
  let i = 0

  while (size >= 1024 && i < byteUnits.length - 1) {
    size /= 1024
    i++
  }

  return size.toFixed(2) + ' ' + byteUnits[i]
}

/** 图表按最大值选单位，数据除以 divisor 后作图，刻度才没有零头 */
const byteScale = (max: number) => {
  const power = max < 1 ? 0 : Math.floor(Math.log2(max) / 10)
  return { divisor: 1024 ** power, unit: byteUnits[power]! }
}

const joinPath = (dir: string, name: string) => dir.replace(/\/+$/, '') + '/' + name

// 相对路径没有上级，返回根目录
const dirname = (path: string) => {
  const i = path.lastIndexOf('/')
  return path.startsWith('/') && i > 0 ? path.slice(0, i) : '/'
}

/** 带序号的文件名，如 a-1.txt、a-1.tar.gz */
const numberedName = (path: string, n: number) => {
  const [, base, ext = ''] = getFilename(path).match(/^(.+?)(\.tar\.\w+|\.[^.]*)?$/s)!
  return `${base}-${n}${ext}`
}

/** 为每个路径找出同目录下未被占用的文件名，occupied 为另需避开的路径 */
const uniqueNames = async (
  paths: string[],
  occupied: string[],
  exist: (paths: string[]) => Promise<boolean[]>,
) => {
  const names = paths.map(() => '')
  const reserved = new Set(occupied)
  const batch = 10
  for (let offset = 1; offset <= 1000 && names.includes(''); offset += batch) {
    const candidates = paths.flatMap((path, index) =>
      names[index]
        ? []
        : Array.from({ length: batch }, (_, k) => {
            const name = numberedName(path, offset + k)
            return { index, name, target: joinPath(dirname(path), name) }
          }),
    )
    const exists = await exist(candidates.map(({ target }) => target))
    candidates.forEach(({ index, name, target }, i) => {
      if (names[index] || exists[i] || reserved.has(target)) return
      names[index] = name
      reserved.add(target)
    })
  }
  return names.map((name, index) => name || numberedName(paths[index]!, Date.now()))
}

// name 为相对路径，文件夹上传时含子目录
export interface PickedFile {
  file: File
  name: string
}

// 目录选择时保留相对路径
const filesFromInput = (list: FileList | null): PickedFile[] =>
  Array.from(list ?? []).map((file) => ({ file, name: file.webkitRelativePath || file.name }))

// DataTransfer 在事件结束后失效，须先同步取出 entry
const readDroppedFiles = async (dt: DataTransfer | null): Promise<PickedFile[]> => {
  const roots = Array.from(dt?.items ?? [])
    .filter((item) => item.kind === 'file')
    .map((item) => ({ entry: item.webkitGetAsEntry(), file: item.getAsFile() }))

  const result: PickedFile[] = []
  const walk = async (entry: FileSystemEntry, prefix: string) => {
    const name = prefix ? `${prefix}/${entry.name}` : entry.name
    if (entry.isFile) {
      const file = await new Promise<File>((resolve, reject) =>
        (entry as FileSystemFileEntry).file(resolve, reject),
      )
      result.push({ file, name })
      return
    }
    if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader()
      let batch: FileSystemEntry[]
      do {
        batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
          reader.readEntries(resolve, reject),
        )
        for (const child of batch) await walk(child, name)
      } while (batch.length > 0)
    }
  }

  for (const { entry, file } of roots) {
    if (entry) await walk(entry, '')
    else if (file) result.push({ file, name: file.name })
  }
  return result
}

export {
  byteScale,
  checkName,
  checkPath,
  dirname,
  filesFromInput,
  formatBytes,
  formatSpeed,
  formatPercent,
  getFileIcon,
  getFilename,
  isCompress,
  isImage,
  joinPath,
  languageByPath,
  readDroppedFiles,
  uniqueNames,
}
