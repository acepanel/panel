import { Button, Typography } from 'antd'
import { useState } from 'react'

import AppModal from '@/components/system/AppModal'
import { $gettext } from '@/utils/gettext'

interface SqlDetailProps {
  sql?: string
  title?: string
}

/** 单行显示 SQL 等长语句，点开看全文并可复制 */
export default function SqlDetail({ sql, title = 'SQL' }: SqlDetailProps) {
  const [open, setOpen] = useState(false)
  if (!sql) return '-'

  return (
    <>
      <Button
        type="link"
        size="small"
        className="max-w-full justify-start px-0 font-mono text-inherit hover:text-brand"
        onClick={() => setOpen(true)}
      >
        <span className="truncate">{sql}</span>
      </Button>
      <AppModal open={open} onOpenChange={setOpen} title={title} mask={{ closable: true }}>
        <Typography.Paragraph
          copyable={{ tooltips: $gettext('Copy') }}
          className="mb-0 font-mono break-words whitespace-pre-wrap"
        >
          {sql}
        </Typography.Paragraph>
      </AppModal>
    </>
  )
}
