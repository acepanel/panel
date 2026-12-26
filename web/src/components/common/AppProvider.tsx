import { StyleProvider } from '@ant-design/cssinjs'
import { LoadingOutlined } from '@ant-design/icons'
import { QueryClientProvider } from '@tanstack/react-query'
import { App, ConfigProvider, Empty } from 'antd'
import { useLayoutEffect, type ReactNode } from 'react'

import { useAntdTheme } from '@/design'
import { useThemeStore } from '@/stores'
import { bindFeedback } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import LoadingBar from './LoadingBar'

function FeedbackHolder() {
  const feedback = App.useApp()
  useLayoutEffect(() => bindFeedback(feedback), [feedback])
  return null
}

export default function AppProvider({ children }: { children: ReactNode }) {
  const darkMode = useThemeStore((state) => state.darkMode)
  const antdLocale = useThemeStore((state) => state.antdLocale)
  const theme = useAntdTheme(darkMode)

  return (
    <StyleProvider layer>
      <ConfigProvider
        theme={theme}
        locale={antdLocale}
        // 指定图标后不播放加载图标的收起动画，该动画会把图标残留在按钮里
        button={{ autoInsertSpace: false, loadingIcon: <LoadingOutlined /> }}
        empty={{ image: Empty.PRESENTED_IMAGE_SIMPLE }}
        // 指标数字统一等宽
        statistic={{ classNames: { content: 'tabular-nums' } }}
        progress={{ classNames: { indicator: 'tabular-nums' } }}
        // 较长的译文换行显示
        tag={{ className: 'whitespace-normal' }}
        form={{
          colon: false,
          validateMessages: { required: $gettext('This field is required') },
          scrollToFirstError: { focus: true, block: 'center' },
        }}
      >
        <QueryClientProvider client={queryClient}>
          <App className="h-full">
            <FeedbackHolder />
            <LoadingBar />
            {children}
          </App>
        </QueryClientProvider>
      </ConfigProvider>
    </StyleProvider>
  )
}
