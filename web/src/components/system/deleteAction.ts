import type { ReactNode } from 'react'

import { $gettext } from '@/utils/gettext'

import type { RowAction } from './RowActions'

interface DeleteActionOptions extends Pick<RowAction, 'onClick' | 'disabled'> {
  /** 确认框里写明删除的是哪一项，还有其它要交代的改传 content */
  name?: string
  content?: ReactNode
  /** 内容会一并丢失的项传 5 */
  countdown?: number
}

/** 操作列里的删除 */
export const deleteAction = ({
  name = '',
  content = $gettext('Are you sure you want to delete %{ name }?', { name }),
  countdown,
  ...action
}: DeleteActionOptions): RowAction => ({
  key: 'delete',
  label: $gettext('Delete'),
  danger: true,
  confirm: { content, countdown },
  ...action,
})
