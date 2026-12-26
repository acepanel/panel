import { Modal, type ModalProps } from 'antd'
import clsx from 'clsx'
import { useCallback, useRef } from 'react'

import { useResponsive } from '@/hooks/useResponsive'

import styles from './AppModal.module.css'

const widths = {
  sm: { width: '40rem' },
  md: { width: '60vw', style: { maxWidth: '60rem' } },
  lg: { width: '70vw', style: { maxWidth: '67.5rem' } },
  full: { width: '90vw' },
}

// 能直接输入的第一个文本框，下拉框会弹出选项，不抢焦点
const FIRST_INPUT = [
  'input:not([type=checkbox],[type=radio],[type=file],[role=combobox],[readonly],[disabled])',
  'textarea:not([readonly],[disabled],.monaco-editor *)',
].join()

/** 聚焦第一个文本框，已有输入框聚焦时不动，内容还在加载时等它出现 */
function focusFirstInput(panel: HTMLElement) {
  const settle = () => {
    if (!panel.isConnected || panel.querySelector('input:focus, textarea:focus')) return true
    // 编辑器排在文本框之前时不聚焦，避免误改后面的字段
    const input = panel.querySelector<HTMLElement>(`${FIRST_INPUT}, [data-editor]`)
    if (!input?.dataset.editor) input?.focus()
    return !!input || !panel.querySelector('.ant-skeleton')
  }
  if (settle()) return
  const observer = new MutationObserver(() => {
    if (settle()) observer.disconnect()
  })
  observer.observe(panel, { childList: true, subtree: true })
}

interface AppModalProps extends Omit<
  ModalProps,
  'open' | 'width' | 'onOk' | 'onCancel' | 'className' | 'classNames' | 'centered'
> {
  open: boolean
  onOpenChange: (open: boolean) => void
  size?: keyof typeof widths
  /** 高度固定，内容撑满，标签页只滚动当前面板 */
  fill?: boolean
}

/** 顶部对齐，内容在弹窗内滚动。只读弹窗传 mask={{ closable: true }} */
export default function AppModal({
  onOpenChange,
  afterOpenChange,
  size = 'md',
  fill,
  ...props
}: AppModalProps) {
  const { isMobile } = useResponsive()
  const panel = useRef<HTMLDivElement>(null)
  // 打开时先聚焦弹窗本身，否则焦点落在关闭按钮上，带一圈焦点框
  const attachPanel = useCallback((element: HTMLDivElement | null) => {
    panel.current = element
    if (!element?.contains(document.activeElement)) element?.focus({ preventScroll: true })
  }, [])
  const screen = isMobile && size === 'full'

  const handleOpened = (open: boolean) => {
    afterOpenChange?.(open)
    // 手机上会弹出键盘
    if (open && !isMobile) focusFirstInput(panel.current!)
  }

  return (
    <Modal
      destroyOnHidden
      footer={null}
      mask={{ closable: false }}
      panelRef={attachPanel}
      afterOpenChange={handleOpened}
      className={clsx('outline-none', screen ? 'top-0 m-0 max-w-none' : 'top-12 my-0 max-md:top-3')}
      classNames={{
        header: 'mb-4 shrink-0 pe-8',
        container: clsx(
          'flex flex-col max-md:px-4',
          screen
            ? 'h-dvh rounded-none'
            : [
                'max-h-[calc(100dvh-6rem)] max-md:max-h-[calc(100dvh-1.5rem)]',
                fill && (size === 'full' ? 'h-dvh' : 'h-200'),
              ],
        ),
        // 内边距放进滚动区，滚动条贴边，输入框的聚焦边框不被裁掉
        body: clsx(
          '-mx-6 -mt-1 -mb-5 min-h-0 scroll-pb-20 overflow-y-auto rounded-b-lg px-6 pt-1 pb-5 max-md:-mx-4 max-md:px-4',
          (fill || screen) && 'flex-1',
          fill && ['flex flex-col', styles.fill],
        ),
      }}
      {...(isMobile ? { width: screen ? '100vw' : 'calc(100vw - 1.5rem)' } : widths[size])}
      {...props}
      onCancel={() => onOpenChange(false)}
    />
  )
}
