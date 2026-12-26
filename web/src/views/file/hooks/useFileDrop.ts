import { useDrop } from 'ahooks'
import { useState, type RefObject } from 'react'

import { readDroppedFiles, type PickedFile } from '@/utils/file'

/** 接收拖入的文件和文件夹，返回是否正拖着文件经过 */
export function useFileDrop(
  target: RefObject<HTMLElement | null>,
  onFiles: (files: PickedFile[]) => void,
) {
  const [dragging, setDragging] = useState(false)

  const handleDrop = async (data: DataTransfer) => {
    setDragging(false)
    const files = await readDroppedFiles(data)
    if (files.length > 0) onFiles(files)
  }

  useDrop(target, {
    onDragEnter: (event) => setDragging(event!.dataTransfer.types.includes('Files')),
    onDragLeave: () => setDragging(false),
    onDrop: (event) => void handleDrop(event!.dataTransfer),
  })

  return dragging
}
