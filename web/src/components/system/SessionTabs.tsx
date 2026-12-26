import { Tabs, type TabsProps } from 'antd'

import styles from './tabs.module.css'

/** 可关闭的多开标签，选中态与侧边菜单一致 */
export default function SessionTabs(props: Omit<TabsProps, 'type' | 'classNames' | 'more'>) {
  return (
    <Tabs
      type="editable-card"
      // 缺省为悬停展开，触屏选中后不会收起
      more={{ trigger: ['click'] }}
      classNames={{ header: styles.header, item: styles.session, remove: styles.remove }}
      {...props}
    />
  )
}
