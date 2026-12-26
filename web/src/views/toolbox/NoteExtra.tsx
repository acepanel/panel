import { Typography } from 'antd'
import type { ReactNode } from 'react'

import RefreshButton from '@/components/system/RefreshButton'
import { SubTabsExtra } from '@/components/system/SubTabs'
import { useResponsive } from '@/hooks/useResponsive'

interface NoteExtraProps {
  note: ReactNode
  loading: boolean
  onRefresh: () => unknown
}

/** 二级标签行右侧的说明与刷新按钮，手机上放不下，说明另起一行 */
export default function NoteExtra({ note, loading, onRefresh }: NoteExtraProps) {
  const { isMobile } = useResponsive()
  const text = note && <Typography.Text type="secondary">{note}</Typography.Text>

  return (
    <>
      <SubTabsExtra>
        {!isMobile && text}
        <RefreshButton loading={loading} onClick={onRefresh} />
      </SubTabsExtra>
      {isMobile && text && <div className="mb-4">{text}</div>}
    </>
  )
}
