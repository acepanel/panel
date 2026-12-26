import { useSize } from 'ahooks'
import { Empty, Table, Tooltip, type TableColumnType, type TableProps } from 'antd'
import clsx from 'clsx'
import {
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
  type ThHTMLAttributes,
} from 'react'

import { usePx } from '@/design/scale'
import { useResponsive } from '@/hooks/useResponsive'
import { $gettext } from '@/utils/gettext'

import styles from './DataTable.module.css'

export interface DataTableColumn<T> extends Omit<TableColumnType<T>, 'align'> {
  /** 数字列写 end，自动用等宽数字 */
  align?: 'center' | 'end'
  resizable?: boolean
}

export interface DataTableProps<T> extends Omit<TableProps<T>, 'columns' | 'loading' | 'locale'> {
  /** 固定内容写 width，长短不定的写 minWidth，两者之和即横向滚动宽度。key 为 actions 的列固定在右侧 */
  columns: DataTableColumn<T>[]
  loading?: boolean
  striped?: boolean
  /** 占满父级的剩余高度并在表内滚动，父级须是定高的 flex 列 */
  fill?: boolean
  /** 列表为空时的说明，缺省为 No data */
  emptyText?: ReactNode
  /** 列表为空时的主动作，筛选无结果时不传 */
  emptyAction?: ReactNode
}

interface HeaderCellProps extends ThHTMLAttributes<HTMLTableCellElement> {
  onResizeStart?: (th: HTMLTableCellElement) => void
  onResize?: (width: number) => void
}

function HeaderCell({ onResizeStart, onResize, children, ...props }: HeaderCellProps) {
  const start = useRef<{ x: number; width: number } | null>(null)
  if (!onResize) return <th {...props}>{children}</th>

  const handleDown = (e: PointerEvent<HTMLSpanElement>) => {
    const th = e.currentTarget.closest('th')!
    e.currentTarget.setPointerCapture(e.pointerId)
    start.current = { x: e.clientX, width: th.offsetWidth }
    onResizeStart?.(th)
  }
  const handleMove = (e: PointerEvent<HTMLSpanElement>) => {
    if (start.current) onResize(Math.max(48, start.current.width + e.clientX - start.current.x))
  }
  const handleEnd = () => {
    start.current = null
  }

  return (
    <th {...props}>
      {children}
      <span
        className="absolute inset-y-0 end-0 z-1 w-2 cursor-col-resize touch-none select-none"
        onClick={(e) => e.stopPropagation()}
        onPointerDown={handleDown}
        onPointerMove={handleMove}
        onPointerUp={handleEnd}
        onPointerCancel={handleEnd}
      />
    </th>
  )
}

const components = { header: { cell: HeaderCell } }

/** 让提示直接定位到已有的单元格 */
function CellAnchor({ cell, ref }: { cell: HTMLElement; ref?: Ref<HTMLElement> }) {
  useImperativeHandle(ref, () => cell, [cell])
  return null
}

interface OverflowTipProps {
  className: string
  children: ReactNode
  ref: Ref<HTMLDivElement>
}

/** 全表共用一个提示，只在内容被截断时出现 */
function OverflowTip({ className, children, ref }: OverflowTipProps) {
  const [cell, setCell] = useState<HTMLElement | null>(null)

  const handleOver = (e: MouseEvent) => {
    const target = (e.target as Element).closest<HTMLElement>('.ant-table-cell-ellipsis')
    // 固定列与可排序的表头由内层元素截断
    const box = target?.querySelector('.ant-table-cell-content, .ant-table-column-title') ?? target
    setCell(box && box.scrollWidth > box.clientWidth ? target : null)
  }

  return (
    <div
      ref={ref}
      className={className}
      onMouseOver={handleOver}
      onMouseLeave={() => setCell(null)}
    >
      {children}
      {cell && (
        <Tooltip
          open
          title={cell.innerText}
          // 长内容会盖住单元格，不拦截鼠标才不会反复开关
          classNames={{ root: 'pointer-events-none max-w-[min(40rem,90vw)]' }}
        >
          <CellAnchor cell={cell} />
        </Tooltip>
      )}
    </div>
  )
}

interface Sizes {
  widths: Record<string, number>
  /** 勾选列宽度 */
  rest: number
  /** 占满剩余空间的列，widths 中记录它的最小宽度 */
  filler?: string
}

/** 操作列固定在右侧，手机上收成一个图标的宽度 */
const pinActions = <T,>(column: DataTableColumn<T>, isMobile: boolean): DataTableColumn<T> => {
  if (column.key !== 'actions') return column
  if (!isMobile) return { ...column, fixed: 'end' }
  return { ...column, fixed: 'end', title: '', width: 48, align: 'center', className: 'px-0' }
}

const baseWidthOf = <T,>({ width, minWidth }: DataTableColumn<T>) =>
  Number(width ?? minWidth ?? 120)

/** 分配剩余空间的权重，内容长短不定的列多分一些，操作列不变 */
const weightOf = <T,>(column: DataTableColumn<T>) =>
  column.key === 'actions' ? 0 : baseWidthOf(column) * (column.width ? 1 : 2)

export default function DataTable<T extends object>({
  columns: source,
  dataSource,
  striped,
  fill,
  emptyText = $gettext('No data'),
  emptyAction,
  virtual,
  scroll,
  rowClassName,
  rowSelection,
  pagination = false,
  loading = false,
  ...props
}: DataTableProps<T>) {
  const { isMobile } = useResponsive()
  const columns = source.map((column) => pinActions(column, isMobile))
  const [sizes, setSizes] = useState<Sizes | null>(null)
  const wrapper = useRef<HTMLDivElement>(null)
  const container = useSize(wrapper)
  const px = usePx()
  // 虚拟滚动只接受数字高度，由此把 vh 换算成像素
  const viewport = useSize(virtual ? document.documentElement : null)

  // 表头和分页占去的高度
  const [chrome, setChrome] = useState(0)
  useLayoutEffect(() => {
    const body = wrapper.current!.querySelector<HTMLElement>(
      '.ant-table-tbody-virtual, .ant-table-body',
    )
    const table = wrapper.current!.firstElementChild as HTMLElement
    if (fill && body) setChrome(table.offsetHeight - body.offsetHeight)
  }, [fill, container, dataSource])

  const heightOf = (y: string | number | undefined) => {
    // 隐藏时高度为 0，仍须给出高度以保持虚拟滚动
    if (fill) return Math.max(100, (container?.height ?? 0) - chrome)
    if (!viewport || typeof y !== 'string') return y
    return Math.round((viewport.height * parseFloat(y)) / 100)
  }

  const keyOf = (column: DataTableColumn<T>) => String(column.key ?? column.dataIndex)

  // 固定各列现有宽度，只留右侧一列占满剩余空间
  const handleResizeStart = (th: HTMLTableCellElement) => {
    const widths: Record<string, number> = {}
    let rest = 0
    for (const cell of th.parentElement!.querySelectorAll<HTMLElement>(
      'th:not(.ant-table-cell-scrollbar)',
    )) {
      if (cell.dataset.key) widths[cell.dataset.key] = cell.offsetWidth
      else rest += cell.offsetWidth
    }

    const index = columns.findIndex((column) => keyOf(column) === th.dataset.key)
    const right = columns.slice(index + 1)
    const others = right.length > 0 ? right : columns.slice(0, index)
    const column = others.find(({ width }) => !width) ?? others.at(-1)
    const filler = column && keyOf(column)
    if (filler) {
      const min = px(Number(column.minWidth ?? column.width ?? 120))
      widths[filler] = Math.min(widths[filler]!, min)
    }
    setSizes({ widths, rest, filler })
  }

  const minTotal = columns.reduce(
    (sum, column) => sum + px(baseWidthOf(column)),
    (rowSelection ? px(32) : 0) + (props.expandable ? px(48) : 0),
  )
  const spare = Math.max(0, (container?.width ?? 0) - minTotal)
  const totalWeight = columns.reduce((sum, column) => sum + weightOf(column), 0)
  const lastGrowing = columns.findLast(weightOf)

  const widthOf = (column: DataTableColumn<T>) => {
    const key = keyOf(column)
    if (sizes) return key === sizes.filler ? undefined : sizes.widths[key]
    // 由它占满取整后的余数
    if (column === lastGrowing) return undefined
    return px(baseWidthOf(column)) + Math.floor((spare * weightOf(column)) / totalWeight)
  }

  const mergedColumns: TableColumnType<T>[] = columns.map((item) => {
    const { resizable, minWidth, ...column } = item
    const key = keyOf(column)
    const headerProps = {
      'data-key': key,
      onResizeStart: handleResizeStart,
      onResize:
        resizable &&
        ((width: number) =>
          setSizes((prev) => prev && { ...prev, widths: { ...prev.widths, [key]: width } })),
    } as HTMLAttributes<HTMLElement>
    return {
      ...column,
      width: widthOf(item),
      // 虚拟滚动的单元格不会窄于 minWidth，拖窄后会与表头错位
      minWidth: sizes || !minWidth ? undefined : px(minWidth),
      ellipsis: column.ellipsis && { showTitle: false },
      className: clsx(column.align === 'end' && 'tabular-nums', column.className),
      onHeaderCell: () => headerProps,
    }
  })
  const scrollX = sizes
    ? Object.values(sizes.widths).reduce((sum, width) => sum + width, sizes.rest)
    : (scroll?.x ?? minTotal)

  return (
    <OverflowTip
      ref={wrapper}
      className={clsx(styles.table, fill && 'min-h-0 flex-1 overflow-hidden')}
    >
      <Table<T>
        showSorterTooltip={false}
        sortDirections={['descend', 'ascend']}
        {...props}
        virtual={virtual}
        // 首次加载时传 undefined 才不显示空状态
        dataSource={loading && !dataSource?.length ? undefined : dataSource}
        // 已有数据时短请求不闪遮罩
        loading={{ spinning: loading, delay: dataSource?.length ? 300 : 0 }}
        columns={mergedColumns}
        // 虚拟滚动时没有数字宽度的列会平分剩余空间
        rowSelection={rowSelection && { columnWidth: sizes?.rest ?? px(32), ...rowSelection }}
        components={components}
        scroll={{ ...scroll, x: scrollX, y: heightOf(scroll?.y) }}
        locale={{ emptyText: <Empty description={emptyText}>{emptyAction}</Empty> }}
        pagination={pagination}
        rowClassName={(record, index, indent) => {
          const own =
            typeof rowClassName === 'function' ? rowClassName(record, index, indent) : rowClassName
          return clsx(striped && index % 2 === 1 && styles.striped, own)
        }}
      />
    </OverflowTip>
  )
}
