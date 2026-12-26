import { arrayMove } from '@dnd-kit/helpers'
import { useMemo } from 'react'

export type SetList<T> = (update: (prev: T[]) => T[]) => void

export interface ListEditor<T> {
  add: (item: T) => void
  patch: (id: string, next: Partial<T>) => void
  remove: (id: string) => void
  move: (from: number, to: number) => void
}

/** 可编辑列表的增删改移，setList 须引用稳定 */
export function useListEditor<T extends { _id: string }>(setList: SetList<T>): ListEditor<T> {
  return useMemo(
    () => ({
      add: (item) => setList((list) => [...list, item]),
      patch: (id, next) =>
        setList((list) => list.map((item) => (item._id === id ? { ...item, ...next } : item))),
      remove: (id) => setList((list) => list.filter((item) => item._id !== id)),
      move: (from, to) => setList((list) => arrayMove(list, from, to)),
    }),
    [setList],
  )
}
