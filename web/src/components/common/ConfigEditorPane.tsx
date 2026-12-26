import { hashKey, useQuery, type QueryKey } from '@tanstack/react-query'
import { Alert, Flex, Form, Typography } from 'antd'
import { useState, type ReactNode } from 'react'

import FormActions from '@/components/system/FormActions'
import LoadState from '@/components/system/LoadState'
import { useDraft } from '@/hooks/useDraft'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import CommonEditor from './CommonEditor'

interface ConfigEditorPaneProps {
  /** 同时用于保存未提交的修改 */
  queryKey: QueryKey
  /** 须同步发起请求，失败时代替编辑器显示原因 */
  fetch: () => Promise<string>
  /** 须同步发起请求，失败时在编辑器上方显示原因 */
  save: (content: string) => Promise<unknown>
  /** 保存前的确认，返回 false 时不保存 */
  onBeforeSave?: () => Promise<boolean>
  /** 返回 true 表示已自行提示成功 */
  onSaved?: () => unknown
  tip?: string
  lang?: string
  /** CSS 高度，缺省撑到页面底部 */
  height?: string
  /** 保存后会重启服务 */
  restart?: boolean
  /** 编辑器上方的一行操作，如选择文件 */
  children?: ReactNode
}

export default function ConfigEditorPane({
  fetch,
  tip,
  children,
  height = `max(20rem, calc(100dvh - ${children ? 24.5 : 21.5}rem))`,
  ...props
}: ConfigEditorPaneProps) {
  const { queryKey } = props
  const { data, error, refetch } = useQuery({ queryKey, queryFn: () => muteAlert(() => fetch()) })

  const renderEditor = () => {
    // 空文件是有效内容
    if (data !== undefined) {
      return <Editor key={hashKey(queryKey)} initial={data} height={height} {...props} />
    }
    return <LoadState error={error} onRetry={refetch} />
  }

  return (
    <Flex vertical gap="medium">
      {children && <Flex>{children}</Flex>}
      <Flex vertical gap="small">
        {tip && <Typography.Text type="secondary">{tip}</Typography.Text>}
        {renderEditor()}
      </Flex>
    </Flex>
  )
}

interface EditorProps extends Omit<ConfigEditorPaneProps, 'fetch' | 'tip' | 'children'> {
  initial: string
}

function Editor({
  queryKey,
  initial,
  save,
  onBeforeSave,
  onSaved,
  lang,
  height,
  restart,
}: EditorProps) {
  const { draft, setDraft, getDraft } = useDraft<string>(queryKey, initial)
  const [error, setError] = useState('')
  const content = draft ?? initial
  const dirty = content !== initial

  const handleSave = async () => {
    setError('')
    if ((await onBeforeSave?.()) === false) return false
    try {
      await muteAlert(() => save(content))
    } catch (error) {
      setError((error as Error).message)
      throw error
    }
    // 保存期间可能又有修改，编辑器内容保持不变
    setDraft(getDraft() ?? initial, content)
    queryClient.setQueryData(queryKey, content)
    void queryClient.invalidateQueries({ queryKey: ['systemctl', 'status'] })
    if ((await onSaved?.()) !== true) message.success($gettext('Saved successfully'))
  }

  return (
    <Form className="flex flex-col gap-2">
      {error && (
        <Alert
          showIcon
          closable={{ onClose: () => setError('') }}
          type="error"
          title={<div className="whitespace-pre-wrap">{error}</div>}
        />
      )}
      <CommonEditor
        value={content}
        onChange={(value) => setDraft(value === initial ? undefined : value)}
        lang={lang}
        height={height}
      />
      <FormActions
        dirty={dirty}
        resetText={$gettext('Discard')}
        restart={restart}
        onReset={() => {
          setError('')
          setDraft(undefined)
        }}
        onSave={handleSave}
      />
    </Form>
  )
}
