import { Button, Flex } from 'antd'
import clsx from 'clsx'
import type { ReactNode } from 'react'

import { $gettext } from '@/utils/gettext'

import type { AppButtonProps } from './AppButton'
import SubmitButton from './SubmitButton'

import styles from './StickyBar.module.css'

interface ModalFooterProps {
  /** 缺省为 Save */
  okText?: ReactNode
  okButtonProps?: Pick<AppButtonProps, 'danger' | 'disabled' | 'loading'>
  /** 执行期间不能关闭的弹窗须禁用取消 */
  cancelDisabled?: boolean
  onOk: () => unknown
  onCancel: () => void
  /** 放在左侧的附加操作 */
  extra?: ReactNode
  /** 放在取消左边的次要提交按钮 */
  secondary?: ReactNode
}

/** 弹窗末尾的吸底操作栏，在 Form 内按回车即提交，校验通过才执行 onOk */
export default function ModalFooter({
  okText = $gettext('Save'),
  okButtonProps,
  cancelDisabled = false,
  onOk,
  onCancel,
  extra,
  secondary,
}: ModalFooterProps) {
  return (
    <Flex
      wrap
      gap="small"
      data-footer
      className={clsx(
        // 紧跟表单栅格时，末行表单项的下边距已足够，再上移会盖住它的校验提示
        'sticky -bottom-5 z-10 -mx-6 mt-4 -mb-5 shrink-0 bg-[var(--ant-color-bg-elevated)] px-6 pt-2 pb-5 max-md:-mx-4 max-md:px-4 [.gap-x-6+&]:mt-0',
        styles.bar,
      )}
    >
      {extra}
      {/* 放不下时一起换行 */}
      <Flex gap="small" className="ms-auto">
        {secondary}
        {/* 总是传值，不跟随外层 Form 的 disabled */}
        <Button disabled={cancelDisabled} onClick={onCancel}>
          {$gettext('Cancel')}
        </Button>
        <SubmitButton {...okButtonProps} onSubmit={onOk}>
          {okText}
        </SubmitButton>
      </Flex>
    </Flex>
  )
}
