import { Flex, Tabs } from 'antd'
import clsx from 'clsx'
import { createContext, useContext, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { tabItem } from './tabItem'

import styles from './TableToolbar.module.css'

interface SubTab {
  key: string
  label: ReactNode
  children?: ReactNode
}

interface SubTabsProps {
  /** 缺省由组件自己记录，从第一项开始 */
  activeKey?: string
  onChange?: (key: string) => void
  items: (SubTab | false | null | undefined)[]
  /** 标签行右侧，各项共用的内容 */
  extra?: ReactNode
  /** 切走后保留内容，缺省只挂载当前项 */
  keepMounted?: boolean
  className?: string
}

const SlotContext = createContext<HTMLElement | null>(null)

/** 页面内的二级标签，外观同 SessionTabs */
export default function SubTabs({
  activeKey: controlled,
  onChange,
  items,
  extra,
  keepMounted,
  className,
}: SubTabsProps) {
  const tabs = items.filter((item): item is SubTab => !!item)
  const [current, setCurrent] = useState(tabs[0]?.key)
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const activeKey = controlled ?? current

  return (
    <Tabs
      type="card"
      activeKey={activeKey}
      onChange={(key) => {
        setCurrent(key)
        onChange?.(key)
      }}
      destroyOnHidden={!keepMounted}
      // 缺省为悬停展开，触屏选中后不会收起
      more={{ trigger: ['click'] }}
      className={className}
      classNames={{
        // 手机上放不下时收进“更多”，单个按钮仍与标签同行
        header: 'm-0 min-w-0 flex-auto before:border-none max-md:basis-3/4',
        item: `${tabItem} not-has-[[aria-selected=true]]:hover:bg-bg-subtle`,
      }}
      // 右侧内容放在标签栏之外，换行后标签栏仍按整行宽度计算
      renderTabBar={(props, DefaultTabBar) => (
        <Flex wrap align="center" className="mb-4 gap-x-4 gap-y-2">
          <DefaultTabBar {...props} />
          <Flex
            wrap
            align="center"
            gap="small"
            className={clsx(
              styles.filters,
              styles.aside,
              // 没有内容时不占行
              'ms-auto max-w-full not-has-[>:not(:empty)]:hidden',
            )}
          >
            <div ref={setSlot} className={clsx(styles.filters, 'contents')} />
            {extra}
          </Flex>
        </Flex>
      )}
      items={tabs.map(({ children, ...tab }) => ({
        ...tab,
        // 切走的项立即卸载，否则会按新的筛选条件再请求一次；保留的项不占用标签行右侧
        children: (keepMounted || tab.key === activeKey) && (
          <SlotContext value={tab.key === activeKey ? slot : null}>{children}</SlotContext>
        ),
      }))}
    />
  )
}

/** 写在 SubTabs 的某一项里，内容显示在标签行右侧 */
export function SubTabsExtra({ children }: { children: ReactNode }) {
  const slot = useContext(SlotContext)
  return slot && createPortal(children, slot)
}
