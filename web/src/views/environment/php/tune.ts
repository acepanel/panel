import { decodeNumber, decodeSize, encodeNumber, encodeSize } from '@/utils/tune'

// 键同请求体字段，值为控件下限
export const numberMin: Record<string, number> = {
  max_file_uploads: 0,
  max_execution_time: -1,
  max_input_time: -1,
  max_input_vars: 0,
  session_gc_maxlifetime: 0,
  session_cookie_lifetime: 0,
  pm_max_children: 1,
  pm_start_servers: 1,
  pm_min_spare_servers: 1,
  pm_max_spare_servers: 1,
  opcache_memory_consumption: 8,
  opcache_interned_strings_buffer: 0,
  opcache_max_accelerated_files: 200,
  opcache_revalidate_freq: 0,
}
export const sizeMin: Record<string, number> = {
  upload_max_filesize: 0,
  post_max_size: 0,
  memory_limit: -1,
  opcache_jit_buffer_size: 0,
}

const parseRedisPath = (path: string) => {
  try {
    const url = new URL(path)
    return {
      host: url.hostname || '127.0.0.1',
      port: url.port || '6379',
      password: url.searchParams.get('auth') || '',
    }
  } catch {
    return { host: '127.0.0.1', port: '6379', password: '' }
  }
}

const parseMemcachedPath = (path: string) => {
  const [host, port] = path.split(':')
  return { host: host || '127.0.0.1', port: port || '11211' }
}

const composeSavePath = (values: Record<string, any>): string => {
  const {
    session_save_handler: handler,
    session_redis: redis,
    session_memcached: memcached,
  } = values
  if (handler === 'redis') {
    const path = `tcp://${redis.host || '127.0.0.1'}:${redis.port || '6379'}`
    // phpredis 按查询串解码 auth，须转义
    return redis.password ? `${path}?auth=${encodeURIComponent(redis.password)}` : path
  }
  if (handler === 'memcached') {
    return `${memcached.host || '127.0.0.1'}:${memcached.port || '11211'}`
  }
  return values.session_save_path
}

export const fromTune = (data: Record<string, any>): Record<string, any> => {
  const handler = data.session_save_handler || null
  const path = data.session_save_path ?? ''
  const values = {
    short_open_tag: data.short_open_tag || null,
    date_timezone: data.date_timezone ?? '',
    display_errors: data.display_errors || null,
    error_reporting: data.error_reporting ?? '',
    disable_functions: data.disable_functions ?? '',
    // 控件表示不了的值保留原文字符串
    ...Object.fromEntries(
      Object.entries(numberMin).map(([key, min]) => [key, decodeNumber(data[key], min)]),
    ),
    ...Object.fromEntries(
      Object.entries(sizeMin).map(([key, min]) => [key, decodeSize(data[key], 'M', min)]),
    ),
    session_save_handler: handler,
    session_save_path: path,
    session_redis: parseRedisPath(handler === 'redis' ? path : ''),
    session_memcached: parseMemcachedPath(handler === 'memcached' ? path : ''),
    pm: data.pm || null,
    opcache_jit: data.opcache_jit || null,
  }
  // 可视化字段无法还原的 save_path 改为编辑原文
  return { ...values, session_path_raw: composeSavePath(values) !== path }
}

export const toPayload = (values: Record<string, any>): Record<string, string> => ({
  short_open_tag: values.short_open_tag ?? '',
  date_timezone: values.date_timezone,
  display_errors: values.display_errors ?? '',
  error_reporting: values.error_reporting,
  disable_functions: values.disable_functions,
  ...Object.fromEntries(Object.keys(numberMin).map((key) => [key, encodeNumber(values[key])])),
  ...Object.fromEntries(Object.keys(sizeMin).map((key) => [key, encodeSize(values[key])])),
  session_save_handler: values.session_save_handler ?? '',
  session_save_path: values.session_path_raw ? values.session_save_path : composeSavePath(values),
  pm: values.pm ?? '',
  opcache_jit: values.opcache_jit ?? '',
})
