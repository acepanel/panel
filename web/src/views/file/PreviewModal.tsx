import { useQuery } from '@tanstack/react-query'
import { Flex, Image } from 'antd'
import { useState } from 'react'

import file from '@/api/panel/file'
import AppModal from '@/components/system/AppModal'
import LoadState from '@/components/system/LoadState'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

interface PreviewModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  path: string
}

export default function PreviewModal({ open, onOpenChange, path }: PreviewModalProps) {
  // 双击打开时，第二击会落在遮罩上
  const [opened, setOpened] = useState(false)

  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      afterOpenChange={setOpened}
      mask={{ closable: opened }}
      title={$gettext('Preview - ') + path}
    >
      <Preview path={path} />
    </AppModal>
  )
}

function Preview({ path }: { path: string }) {
  const { data, error, refetch } = useQuery({
    queryKey: ['file', 'content', path],
    queryFn: () => muteAlert(() => file.content(path)),
  })
  if (!data) return <LoadState error={error} onRetry={refetch} />

  return (
    <Flex justify="center">
      <Image preview={false} src={`data:${data.mime};base64,${data.content}`} alt={path} />
    </Flex>
  )
}
