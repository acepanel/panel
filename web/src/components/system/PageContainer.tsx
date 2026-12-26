import { Card, Flex } from 'antd'
import clsx from 'clsx'
import type { ReactNode } from 'react'

import AppFooter from '@/components/common/AppFooter'
import { useResponsive } from '@/hooks/useResponsive'

interface PageTab {
  key: string
  label: ReactNode
}

interface PageContainerProps {
  children: ReactNode
  /** 页面顶层标签，切换后由页面自己决定渲染什么 */
  tabs?: (PageTab | false | null | undefined)[]
  activeTab?: string
  onTabChange?: (key: string) => void
  /** 标签栏右侧内容 */
  tabExtra?: ReactNode
  showFooter?: boolean
  /** 内容占满剩余高度并自行滚动，主体写 min-h，放不下时卡片滚动 */
  flex?: boolean
  /** 不套卡片 */
  bare?: boolean
}

export default function PageContainer({
  children,
  tabs,
  activeTab,
  onTabChange,
  tabExtra,
  showFooter,
  flex,
  bare,
}: PageContainerProps) {
  const { isMobile } = useResponsive()

  return (
    <section
      className={clsx(
        'flex min-h-0 flex-1 flex-col gap-4 p-3 md:p-4',
        // 避开右下角最小化的窗口
        'in-[body:has(>[data-dock]>:not(.hidden))]:mb-14',
        flex ? 'overflow-hidden' : 'cus-scroll-y',
      )}
    >
      {bare ? (
        <Flex vertical gap="medium" className={clsx('flex-1', flex && 'min-h-0')}>
          {children}
        </Flex>
      ) : (
        <Card
          variant="borderless"
          size={isMobile ? 'small' : undefined}
          tabList={tabs?.filter((tab): tab is PageTab => !!tab)}
          activeTabKey={activeTab}
          onTabChange={onTabChange}
          tabBarExtraContent={tabExtra && <div className="ms-3">{tabExtra}</div>}
          // 缺省为悬停展开，触屏选中后不会收起
          tabProps={{ more: { trigger: ['click'] }, tabBarGutter: isMobile ? 20 : undefined }}
          className={flex ? 'flex min-h-0 flex-1 flex-col' : 'flex-auto shrink-0'}
          classNames={{
            header: 'md:px-6',
            body: clsx('max-md:p-3 md:p-6', flex && 'flex cus-scroll-y min-h-0 flex-1 flex-col'),
          }}
        >
          {children}
        </Card>
      )}
      {showFooter && !flex && <AppFooter />}
    </section>
  )
}
