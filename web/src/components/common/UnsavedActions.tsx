import { Button } from 'antd'
import { useState } from 'react'

import AppButton from '@/components/system/AppButton'
import { $gettext } from '@/utils/gettext'

interface UnsavedActionsProps {
  onBack: () => void
  onDiscard: () => void
  /** 不传则不显示保存按钮 */
  onSave?: () => Promise<unknown>
}

/** 未保存提示的按钮，保存期间不能返回或放弃 */
export default function UnsavedActions({ onBack, onDiscard, onSave }: UnsavedActionsProps) {
  const [saving, setSaving] = useState(false)

  return (
    <>
      <Button disabled={saving} onClick={onBack}>
        {$gettext('Go Back')}
      </Button>
      <Button danger disabled={saving} onClick={onDiscard}>
        {$gettext('Discard')}
      </Button>
      {onSave && (
        <AppButton
          type="primary"
          onClick={() => {
            setSaving(true)
            return onSave()
          }}
        >
          {$gettext('Save')}
        </AppButton>
      )}
    </>
  )
}
