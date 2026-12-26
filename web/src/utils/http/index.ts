import { useUserStore } from '@/stores/modules/user'
import { message, modal } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'

export interface HttpOptions {
  /** 查询参数，值为 undefined 的不发送 */
  params?: object
  signal?: AbortSignal
  /** 失败时不弹提示，由调用方展示 */
  noAlert?: boolean
}

export interface UploadOptions extends Omit<HttpOptions, 'params'> {
  onProgress?: (progress: { loaded: number; total: number }) => void
}

/** 接口请求失败，提示已在本模块处理 */
export class HttpError extends Error {}

interface RawResponse {
  status: number
  statusText: string
  contentType: string
  text: string
}

const buildURL = (url: string, params: object = {}) => {
  const query = Object.entries(params)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
    .join('&')
  return import.meta.env.VITE_BASE_API + url + (query && `?${query}`)
}

const isJSON = (contentType: string) => contentType.includes('application/json')

const parseJSON = ({ contentType, text }: RawResponse) => {
  if (!isJSON(contentType)) return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

const unparsedMessage = ({ status, contentType, text }: RawResponse) => {
  if (status === 200 || isJSON(contentType)) return $gettext('Failed to parse response')
  // 反向代理和入口伪装返回的错误页不作为提示内容
  return contentType.includes('text/html') ? '' : text
}

const defaultMessage = (status: number) => {
  switch (status) {
    case 400:
    case 422:
      return $gettext('Invalid request parameters')
    case 401:
    case 418:
      return $gettext('Login expired')
    case 403:
      return $gettext('Permission denied')
    case 404:
      return $gettext('Resource not found')
    case 500:
      return $gettext('Server error')
    default:
      return `${$gettext('Unknown error')} (${status})`
  }
}

const alerting = new Set<string>()

/** 轮询反复失败时，内容相同的弹窗只留一个 */
const alertError = (title: string, content: string) => {
  if (alerting.has(content)) return
  alerting.add(content)
  modal.error({
    title,
    content,
    // 命令输出和配置校验的错误是多行的
    className: 'whitespace-pre-wrap',
    mask: { closable: false },
    afterClose: () => alerting.delete(content),
  })
}

/** 解出 data，失败时统一提示并抛出 HttpError */
async function settle(sending: Promise<RawResponse>, noAlert?: boolean) {
  const response = await sending.catch((error: Error) => {
    // 主动中止不提示
    if (error.name === 'AbortError') throw new HttpError(error.message, { cause: error })
    const msg = $gettext('Network error, please check your connection')
    if (!noAlert) alertError($gettext('Request failed'), msg)
    throw new HttpError(msg, { cause: error })
  })

  const { status, statusText } = response
  const body = parseJSON(response)
  if (status === 200 && body) return body.data

  const text: string = body ? (body.msg ?? '') : unparsedMessage(response)
  const msg = text.trim() || statusText || defaultMessage(status)
  if (status === 401) useUserStore.getState().logout()
  else if (status === 418) useUserStore.getState().refresh()
  else if (!noAlert) {
    if (status === 422) message.error(msg)
    else alertError($gettext('Error'), msg)
  }
  throw new HttpError(msg)
}

let muted = false

/** 当前是否静默，连续发多个请求的函数须在首个 await 前读取，传给后续请求 */
export const isAlertMuted = () => muted

/** send 同步发起的请求失败时不弹提示，由调用方汇总 */
export function muteAlert<T>(send: () => T) {
  muted = true
  try {
    return send()
  } finally {
    muted = false
  }
}

const request = (method: string, url: string, data?: unknown, options: HttpOptions = {}) => {
  const { params, signal, noAlert = muted } = options
  const init: RequestInit = { method, signal }
  if (data instanceof FormData) init.body = data
  else if (data !== undefined) {
    init.headers = { 'Content-Type': 'application/json' }
    init.body = JSON.stringify(data)
  }
  const send = async () => {
    const response = await fetch(buildURL(url, params), init)
    return {
      status: response.status,
      statusText: response.statusText,
      contentType: response.headers.get('Content-Type') ?? '',
      text: await response.text(),
    }
  }
  return settle(send(), noAlert)
}

// fetch 没有上传进度，只有上传走 XMLHttpRequest
const upload = (url: string, formData: FormData, options: UploadOptions = {}) => {
  const { signal, noAlert, onProgress } = options
  const send = new Promise<RawResponse>((resolve, reject) => {
    signal?.throwIfAborted()
    const xhr = new XMLHttpRequest()
    const abort = () => xhr.abort()
    xhr.open('POST', buildURL(url))
    xhr.upload.onprogress = (e) => onProgress?.({ loaded: e.loaded, total: e.total })
    xhr.onload = () =>
      resolve({
        status: xhr.status,
        statusText: xhr.statusText,
        contentType: xhr.getResponseHeader('Content-Type') ?? '',
        text: xhr.responseText,
      })
    xhr.onerror = () => reject(new TypeError('Network Error'))
    xhr.onabort = () => reject(signal?.reason)
    xhr.onloadend = () => signal?.removeEventListener('abort', abort)
    signal?.addEventListener('abort', abort)
    xhr.send(formData)
  })
  return settle(send, noAlert)
}

export const http = {
  get: <T = any>(url: string, options?: HttpOptions): Promise<T> =>
    request('GET', url, undefined, options),
  post: <T = any>(url: string, data?: unknown, options?: HttpOptions): Promise<T> =>
    request('POST', url, data, options),
  put: <T = any>(url: string, data?: unknown, options?: HttpOptions): Promise<T> =>
    request('PUT', url, data, options),
  delete: <T = any>(url: string, data?: unknown, options?: HttpOptions): Promise<T> =>
    request('DELETE', url, data, options),
  upload: <T = any>(url: string, formData: FormData, options?: UploadOptions): Promise<T> =>
    upload(url, formData, options),
}
