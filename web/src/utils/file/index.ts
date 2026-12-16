const getExt = (filename: string) => {
  const dot = filename.lastIndexOf('.')
  if (dot === -1 || dot === 0) {
    return ''
  }
  return filename.slice(dot + 1)
}

const getBase = (filename: string) => {
  const dot = filename.lastIndexOf('.')
  if (dot === -1 || dot === 0) {
    return filename
  }
  return filename.slice(0, dot)
}

const getIconByExt = (ext: string) => {
  switch (ext.toLowerCase()) {
    case 'png':
    case 'jpg':
    case 'jpeg':
    case 'gif':
    case 'webp':
    case 'svg':
      return 'mdi-file-image-outline'

    case 'mp4':
    case 'avi':
    case 'mkv':
    case 'rmvb':
    case 'mov':
      return 'mdi-file-video-outline'

    case 'mp3':
    case 'flac':
    case 'wav':
    case 'ape':
    case 'ogg':
      return 'mdi-file-music-outline'

    case 'zip':
    case 'bz2':
    case 'tar':
    case 'gz':
    case 'tgz':
    case 'xz':
    case '7z':
    case 'rar':
      return 'mdi-archive-outline'

    case 'doc':
    case 'docx':
    case 'xls':
    case 'xlsx':
    case 'ppt':
    case 'pptx':
      return 'mdi-file-document-outline'

    case 'pdf':
      return 'mdi-file-pdf-box'

    case 'txt':
    case 'md':
    case 'log':
    case 'conf':
    case 'ini':
    case 'yaml':
    case 'yml':
      return 'mdi-file-document-outline'

    case 'html':
    case 'htm':
    case 'xml':
    case 'json':
    case 'js':
    case 'css':
    case 'ts':
    case 'vue':
    case 'jsx':
    case 'tsx':
    case 'php':
    case 'java':
    case 'py':
    case 'go':
    case 'rb':
    case 'sh':
      return 'mdi-file-code-outline'

    case '':
      return 'mdi-file-outline'

    default:
      return 'mdi-file-outline'
  }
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

const checkName = (name: string) => {
  return /^[\p{L}\p{N}\p{P}\s]+$/u.test(name)
}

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

const formatPercent = (num: any) => {
  num = Number(num)
  return Number(num.toFixed(2))
}

const formatBytes = (size: any) => {
  size = Number(size)
  const units = ['B', 'KB', 'MB', 'GB', 'TB', 'PB', 'EB', 'ZB', 'YB']
  let i = 0

  while (size >= 1024 && i < units.length - 1) {
    size /= 1024
    i++
  }

  return size.toFixed(2) + ' ' + units[i]
}

const lastDirectory = (path: string) => {
  const parts = path.split('/')
  return parts.pop() || ''
}

const joinPath = (dir: string, name: string) => dir.replace(/\/+$/, '') + '/' + name

// 相对路径没有上级，返回根目录
const dirname = (path: string) => {
  const i = path.lastIndexOf('/')
  return path.startsWith('/') && i > 0 ? path.slice(0, i) : '/'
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
  checkName,
  checkPath,
  dirname,
  filesFromInput,
  formatBytes,
  formatPercent,
  getBase,
  getExt,
  getFilename,
  getIconByExt,
  isCompress,
  isImage,
  joinPath,
  languageByPath,
  lastDirectory,
  readDroppedFiles,
}
