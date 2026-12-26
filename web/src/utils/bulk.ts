import type { Key } from 'react'

import { message, modal } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

interface BulkOptions<K> {
  /** 须同步发起请求，失败原因由本函数汇总 */
  run: (key: K) => Promise<unknown>
  success: string
  /** 失败原因前的名称 */
  nameOf?: (key: K) => string
}

/** 逐项执行并汇总提示结果，返回失败的项 */
export async function runBulk<K extends Key>(
  keys: K[],
  { run, success, nameOf }: BulkOptions<K>,
): Promise<K[]> {
  const results = await Promise.allSettled(keys.map((key) => muteAlert(() => run(key))))
  const failed = keys.flatMap((key, index) => {
    const result = results[index]!
    if (result.status === 'fulfilled') return []
    const reason = (result.reason as Error).message
    return { key, reason: nameOf ? `${nameOf(key)}: ${reason}` : reason }
  })

  if (failed.length === 0) {
    message.success(success)
  } else {
    modal.error({
      title: $gettext('Failed: %{ count }', { count: failed.length }),
      content: [...new Set(failed.map(({ reason }) => reason))].join('\n'),
      className: 'whitespace-pre-wrap',
    })
  }
  return failed.map(({ key }) => key)
}
