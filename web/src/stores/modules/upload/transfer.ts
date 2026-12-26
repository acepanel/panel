import { sha256 } from 'js-sha256'
import pLimit from 'p-limit'

import api from '@/api/panel/file'
import { dirname, getFilename } from '@/utils/file'

interface UploadSource {
  file: File
  /** 服务器上的完整目标路径 */
  target: string
  /** 覆盖已存在的文件 */
  force: boolean
}

interface TransferOptions {
  signal: AbortSignal
  /** 已上传的字节数 */
  onProgress: (loaded: number) => void
}

const CHUNK_THRESHOLD = 20 * 1024 * 1024
const CHUNK_SIZE = 5 * 1024 * 1024
const CHUNK_RETRY = 5
const CHUNK_CONCURRENCY = 3
const SAMPLE_SIZE = 1024 * 1024

export const isChunked = (file: File) => file.size > CHUNK_THRESHOLD

// 非安全上下文没有 crypto.subtle，退回纯 JS 实现
async function sha256Hex(blob: Blob) {
  const data = new Uint8Array(await blob.arrayBuffer())
  if (!globalThis.crypto.subtle) return sha256(data)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** 由大小、修改时间与首中尾采样生成，用于断点续传 */
export function fileIdentifier(file: File) {
  const offsets = [0, Math.floor((file.size - SAMPLE_SIZE) / 2), file.size - SAMPLE_SIZE]
  return sha256Hex(
    new Blob([
      `${file.size}|${file.lastModified}|`,
      ...offsets.map((offset) => file.slice(offset, offset + SAMPLE_SIZE)),
    ]),
  )
}

export async function uploadWhole(source: UploadSource, { signal, onProgress }: TransferOptions) {
  const form = new FormData()
  form.append('path', source.target)
  form.append('file', source.file)
  form.append('force', String(source.force))
  await api.upload(form, { signal, onProgress: ({ loaded }) => onProgress(loaded) })
}

/** onResume 在开始传输前给出服务端已有的字节数 */
export async function uploadChunked(
  { file, target, force }: UploadSource,
  hash: string,
  { signal, onResume, onProgress }: TransferOptions & { onResume: (loaded: number) => void },
) {
  signal.throwIfAborted()
  const path = dirname(target)
  const fileName = getFilename(target)
  const count = Math.ceil(file.size / CHUNK_SIZE)
  const chunkOf = (index: number) => file.slice(index * CHUNK_SIZE, (index + 1) * CHUNK_SIZE)
  const meta = {
    path,
    file_name: fileName,
    file_hash: hash,
    chunk_count: count,
    chunk_size: CHUNK_SIZE,
    force,
  }

  // 服务端返回已有分块，续传时跳过
  const { uploaded_chunks: existing } = await api.chunkStart(meta)
  signal.throwIfAborted()
  const uploaded = new Set<number>(existing)

  // 各分块已发送的字节数
  const sent = new Map([...uploaded].map((index) => [index, chunkOf(index).size]))
  const total = () => [...sent.values()].reduce((sum, bytes) => sum + bytes, 0)
  onResume(total())
  const report = (index: number, loaded: number) => {
    sent.set(index, loaded)
    onProgress(total())
  }

  const uploadChunk = async (index: number) => {
    // 中止后 p-limit 仍会放出排队的分块
    signal.throwIfAborted()
    const chunk = chunkOf(index)
    const form = new FormData()
    form.append('path', path)
    form.append('file_name', fileName)
    form.append('file_hash', hash)
    form.append('chunk_index', String(index))
    form.append('chunk_hash', await sha256Hex(chunk))
    form.append('file', chunk)
    for (let attempt = 1; ; attempt += 1) {
      signal.throwIfAborted()
      try {
        await api.chunkUpload(form, { signal, onProgress: ({ loaded }) => report(index, loaded) })
        report(index, chunk.size)
        return
      } catch (error) {
        report(index, 0)
        if (signal.aborted || attempt >= CHUNK_RETRY) throw error
        await new Promise((resolve) =>
          setTimeout(resolve, Math.min(1000 * 2 ** (attempt - 1), 8000)),
        )
      }
    }
  }

  const limit = pLimit(CHUNK_CONCURRENCY)
  const pending = Array.from({ length: count }, (_, index) => index).filter(
    (index) => !uploaded.has(index),
  )
  await Promise.all(pending.map((index) => limit(() => uploadChunk(index))))

  signal.throwIfAborted()
  await api.chunkFinish(meta)
}
