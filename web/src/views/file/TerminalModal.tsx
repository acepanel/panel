import PtyTerminalModal from '@/components/common/PtyTerminalModal'
import { $gettext } from '@/utils/gettext'

import { refreshFiles } from './fileOps'

interface TerminalModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 打开后所在的目录 */
  path: string
}

/** 在目录里打开终端，关闭后刷新列表 */
export default function TerminalModal({ open, onOpenChange, path }: TerminalModalProps) {
  return (
    <PtyTerminalModal
      open={open}
      onOpenChange={(open) => {
        onOpenChange(open)
        if (!open) void refreshFiles()
      }}
      title={$gettext('Terminal - %{ path }', { path })}
      command={`cd '${path.replaceAll("'", String.raw`'\''`)}' && exec bash -l`}
    />
  )
}
