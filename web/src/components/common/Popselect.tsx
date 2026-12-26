import { Dropdown, type DropdownProps } from 'antd'
import type { ReactElement, ReactNode } from 'react'

interface PopselectOption<V extends string | number> {
  label: ReactNode
  value: V
}

interface PopselectProps<V extends string | number> extends Pick<DropdownProps, 'trigger'> {
  options: PopselectOption<V>[]
  /** 不传则只作动作菜单，不显示选中态 */
  value?: V
  onChange: (value: V) => void
  children: ReactElement
}

// 触屏上悬停触发会在点选后重新弹出
const defaultTrigger: DropdownProps['trigger'] = matchMedia('(hover: none)').matches
  ? ['click']
  : ['hover']

export default function Popselect<V extends string | number>({
  options,
  value,
  onChange,
  children,
  trigger = defaultTrigger,
}: PopselectProps<V>) {
  return (
    <Dropdown
      trigger={trigger}
      classNames={{ menu: 'max-h-75 overflow-y-auto' }}
      menu={{
        items: options.map(({ label, value }) => ({ key: String(value), label })),
        selectable: value !== undefined,
        selectedKeys: value === undefined ? [] : [String(value)],
        onClick: ({ key }) => {
          const option = options.find((item) => String(item.value) === key)
          if (option) onChange(option.value)
        },
      }}
    >
      {children}
    </Dropdown>
  )
}
