import { hashKey, type QueryKey } from '@tanstack/react-query'
import { create } from 'zustand'

interface Draft {
  /** 适用的服务端内容，保存时新旧两份都算 */
  bases: unknown[]
  value: unknown
}

const useDraftStore = create<Record<string, Draft | undefined>>()(() => ({}))

const same = (a: unknown, b: unknown) => a === b || hashKey([a]) === hashKey([b])

/** 未提交的修改，切换标签和页面后仍在，服务端内容 base 变化后作废 */
export function useDraft<T>(queryKey: QueryKey, base: unknown) {
  const key = hashKey(queryKey)
  const saved = useDraftStore((state) => state[key])
  const draft = saved?.bases.some((item) => same(item, base)) ? (saved.value as T) : undefined

  /** nextBase 为保存后的服务端内容 */
  const setDraft = (value: T | undefined, nextBase = base) =>
    useDraftStore.setState({
      [key]: value === undefined ? undefined : { bases: [base, nextBase], value },
    })

  /** 取最新值，供异步保存结束后使用 */
  const getDraft = () => useDraftStore.getState()[key]?.value as T | undefined

  return { draft, setDraft, getDraft }
}
