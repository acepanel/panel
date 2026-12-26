import { useState } from 'react'

const storageKey = 'page-size'

const readPageSizes = (): Record<string, number> =>
  JSON.parse(localStorage.getItem(storageKey) ?? '{}')

/** 每页条数，用户改过后按 key 记住 */
export function usePageSize(key: string, defaultPageSize = 20) {
  const [pageSize, setPageSize] = useState(() => readPageSizes()[key] ?? defaultPageSize)

  const updatePageSize = (size: number) => {
    if (size === pageSize) return
    localStorage.setItem(storageKey, JSON.stringify({ ...readPageSizes(), [key]: size }))
    setPageSize(size)
  }

  return [pageSize, updatePageSize] as const
}
