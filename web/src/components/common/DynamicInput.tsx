import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import { arrayMove } from '@dnd-kit/helpers'
import { Button, ConfigProvider, Input } from 'antd'
import { useState, type KeyboardEvent, type ReactNode } from 'react'
import { flushSync } from 'react-dom'

import { generateRandomString } from '@/utils/common'
import { $gettext } from '@/utils/gettext'

import SortableList, { DragHandle } from './SortableList'

export interface DynamicInputProps<T> {
  id?: string
  value?: T[] | null
  onChange?: (value: T[]) => void
  /** 新增项的初始值，缺省为空字符串 */
  onCreate?: (index: number) => T
  min?: number
  disabled?: boolean
  placeholder?: string
  /** 回车时先处理本行，返回焦点要前移的行数，缺省移到下一个输入框 */
  onEnter?: (index: number) => number
  /** 缺省渲染单个输入框 */
  children?: (item: T, update: (next: T) => void, index: number) => ReactNode
}

const newId = () => generateRandomString(8)

const firstInput = (row?: Element) => row?.querySelector('input')?.focus()

/** 可增删和拖动排序的列表，回车跳到下一个输入框，在最后一行时新增一行 */
export default function DynamicInput<T = string>({
  id,
  value,
  onChange,
  onCreate = () => '' as T,
  min = 0,
  disabled,
  placeholder,
  onEnter,
  children,
}: DynamicInputProps<T>) {
  const { componentDisabled } = ConfigProvider.useConfig()
  const locked = disabled ?? componentDisabled
  const items = value ?? []

  // 值本身没有标识，各行的键留在本地，外部改值后按长度补齐
  const [ids, setIds] = useState<string[]>([])
  if (ids.length !== items.length) setIds(items.map((_, index) => ids[index] ?? newId()))

  const add = () => {
    setIds([...ids, newId()])
    onChange?.([...items, onCreate(items.length)])
  }
  const remove = (index: number) => {
    setIds(ids.toSpliced(index, 1))
    onChange?.(items.toSpliced(index, 1))
  }
  const move = (from: number, to: number) => {
    setIds(arrayMove(ids, from, to))
    onChange?.(arrayMove(items, from, to))
  }
  const update = (index: number, next: T) => onChange?.(items.with(index, next))

  // 列表内的回车不提交表单
  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const input = e.target
    // 事件会从行内打开的弹窗冒泡上来
    if (!e.currentTarget.contains(input as Node)) return
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
    if (!(input instanceof HTMLInputElement) || input.role === 'combobox') return
    e.preventDefault()
    const list = e.currentTarget
    const rows = () => [...list.querySelectorAll('[data-row]')]
    const index = rows().indexOf(input.closest('[data-row]')!)
    const inputs = [...input.closest('[data-row]')!.querySelectorAll('input')]
    const sibling = inputs[inputs.indexOf(input) + 1]
    if (sibling) return sibling.focus()

    const target = index + (onEnter?.(index) ?? 1)
    const next = rows()[target]
    if (next) return firstInput(next)
    // 空行上回车不再新增
    if (!inputs.some((item) => item.value)) return
    list.querySelector<HTMLElement>('[data-add]')!.click()
    firstInput(rows().at(-1))
  }

  const renderRow = (item: T, index: number) => (
    <div data-row className="flex items-start gap-2">
      {items.length > 1 && !locked && (
        <div className="flex h-8 items-center">
          <DragHandle />
        </div>
      )}
      <div className="min-w-0 flex-1">
        {children ? (
          children(item, (next) => update(index, next), index)
        ) : (
          <Input
            value={item as string}
            disabled={locked}
            placeholder={placeholder}
            onChange={(e) => update(index, e.target.value as T)}
          />
        )}
      </div>
      <Button
        type="text"
        icon={<DeleteOutlined />}
        title={$gettext('Remove')}
        disabled={locked || items.length <= min}
        onClick={() => remove(index)}
      />
    </div>
  )

  return (
    <div id={id} className="flex w-full flex-col gap-2" onKeyDown={handleKeyDown}>
      <SortableList
        items={items.map((item, index) => ({ _id: ids[index] ?? String(index), item }))}
        onMove={move}
        disabled={locked}
      >
        {({ item }, index) => renderRow(item, index)}
      </SortableList>
      <Button
        data-add
        type="dashed"
        block
        disabled={locked}
        icon={<PlusOutlined />}
        // 同步渲染，回车新增后可立即聚焦
        onClick={() => flushSync(add)}
      >
        {$gettext('Add')}
      </Button>
    </div>
  )
}
