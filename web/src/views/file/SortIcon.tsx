import { CaretDownOutlined, CaretUpOutlined } from '@ant-design/icons'
import clsx from 'clsx'

const color = (active: boolean) => (active ? 'text-brand' : 'text-text-disabled')

/** 列表表头的排序标记，未排序时不传 order */
export default function SortIcon({ order }: { order?: 'asc' | 'desc' }) {
  return (
    <span className="inline-flex flex-col text-xs leading-none">
      <CaretUpOutlined className={color(order === 'asc')} />
      <CaretDownOutlined className={clsx('-mt-[0.3em]', color(order === 'desc'))} />
    </span>
  )
}
