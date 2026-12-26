import { Tabs, type TabsProps } from 'antd'

import { tabItem } from './tabItem'

/** 可关闭的多开标签，选中态与侧边菜单一致 */
export default function SessionTabs(props: Omit<TabsProps, 'type' | 'classNames' | 'more'>) {
  return (
    <Tabs
      type="editable-card"
      // 缺省为悬停展开，触屏选中后不会收起
      more={{ trigger: ['click'] }}
      classNames={{
        header:
          'm-0 before:border-none [&_.ant-tabs-nav-add]:rounded-md [&_.ant-tabs-nav-add]:border-none',
        // 未选中时也有底色，与页面内的标签区分
        item: `${tabItem} text-text-secondary not-has-[[aria-selected=true]]:bg-bg-subtle not-has-[[aria-selected=true]]:hover:bg-text-primary/8`,
        remove: 'ms-1.5 -me-1 text-[0.625rem] text-text-tertiary',
      }}
      {...props}
    />
  )
}
