import PreviewModal from './PreviewModal'
import PropertyModal from './PropertyModal'
import ShareModal from './ShareModal'
import TerminalModal from './TerminalModal'
import type { FileInfo } from './types'
import UncompressModal from './UncompressModal'

export type DialogName = 'preview' | 'uncompress' | 'properties' | 'share' | 'terminal'

/** 关闭后保留 name 与 item，收起动画期间内容不变 */
export interface ItemDialog {
  name: DialogName
  item: FileInfo
  open: boolean
}

interface ItemDialogsProps {
  dialog?: ItemDialog
  onClose: () => void
  /** 当前目录 */
  path: string
}

/** 对单个文件打开的弹窗，同时只有一个 */
export default function ItemDialogs({ dialog, onClose, path }: ItemDialogsProps) {
  const full = dialog?.item.full ?? ''
  const propsOf = (name: DialogName) => ({
    open: dialog?.name === name && dialog.open,
    onOpenChange: onClose,
  })

  return (
    <>
      <PreviewModal {...propsOf('preview')} path={full} />
      <UncompressModal {...propsOf('uncompress')} file={full} path={path} />
      <PropertyModal {...propsOf('properties')} fileInfo={dialog?.item} />
      <ShareModal {...propsOf('share')} path={full} />
      <TerminalModal {...propsOf('terminal')} path={full} />
    </>
  )
}
