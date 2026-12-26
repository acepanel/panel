import { Badge, Button, Flex } from 'antd'
import type { ReactNode } from 'react'

import { $gettext } from '@/utils/gettext'

import StickyBar from './StickyBar'
import SubmitButton from './SubmitButton'

interface FormActionsProps {
  /** 有未保存的修改 */
  dirty: boolean
  /** 已修改的项数，传入时代替“未保存的更改” */
  count?: number
  onReset: () => void
  resetText?: ReactNode
  onSave: () => unknown
  /** 保存后会重启服务 */
  restart?: boolean
}

/** 页面表单末尾的吸底保存栏，按回车即保存，校验通过才执行 onSave */
export default function FormActions({
  dirty,
  count,
  onReset,
  resetText = $gettext('Reset'),
  onSave,
  restart,
}: FormActionsProps) {
  return (
    <StickyBar>
      {dirty && (
        <Badge
          status="warning"
          text={
            count === undefined
              ? $gettext('Unsaved Changes')
              : $gettext('%{ count } modified', { count })
          }
        />
      )}
      <Flex gap="small" className="ms-auto">
        {dirty && <Button onClick={onReset}>{resetText}</Button>}
        <SubmitButton disabled={!dirty} onSubmit={onSave}>
          {restart ? $gettext('Save and Restart') : $gettext('Save')}
        </SubmitButton>
      </Flex>
    </StickyBar>
  )
}
