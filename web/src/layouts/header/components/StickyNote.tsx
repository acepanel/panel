import { FormOutlined } from '@ant-design/icons'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Button, Input, Popover, Spin } from 'antd'
import { useState } from 'react'

import setting from '@/api/panel/setting'
import LoadError from '@/components/system/LoadError'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

const memoKey = ['setting', 'getMemo']

function NoteEditor() {
  const {
    data: saved,
    error,
    refetch,
  } = useQuery({ queryKey: memoKey, queryFn: () => muteAlert(() => setting.getMemo()) })
  const [draft, setDraft] = useState<string>()
  const content = draft ?? saved

  const { mutate, isPending } = useMutation({
    mutationFn: async () => {
      await setting.updateMemo(content)
      queryClient.setQueryData(memoKey, content)
      message.success($gettext('Sticky note saved'))
    },
  })
  const disabled = saved === undefined || isPending

  if (error) return <LoadError error={error} onRetry={refetch} />

  return (
    <Spin spinning={disabled}>
      <Input.TextArea
        className="w-[min(25rem,70vw)]"
        rows={8}
        placeholder={$gettext('Write something...')}
        disabled={disabled}
        value={content}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => content !== saved && mutate()}
        // 按 Esc 会直接移除输入框，不触发失焦
        onKeyDown={(e) => e.key === 'Escape' && e.currentTarget.blur()}
      />
    </Spin>
  )
}

export default function StickyNote() {
  return (
    <Popover
      trigger="click"
      placement="bottom"
      destroyOnHidden
      title={$gettext('Sticky Note')}
      content={<NoteEditor />}
    >
      <Button type="text" size="large" icon={<FormOutlined />} title={$gettext('Sticky Note')} />
    </Popover>
  )
}
