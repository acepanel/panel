import { DownOutlined, EllipsisOutlined } from '@ant-design/icons'
import { Dropdown, Flex, type MenuProps } from 'antd'

import { useAsyncPending } from '@/hooks/useAsyncPending'
import { useResponsive } from '@/hooks/useResponsive'
import { confirmAction, confirmDelete } from '@/utils/confirm'
import { $gettext } from '@/utils/gettext'

import AppButton from './AppButton'
import ConfirmDialog, { type ConfirmDialogProps } from './ConfirmDialog'

export interface RowAction {
  key: string
  label: string
  /** 返回 Promise 时，结束前按钮保持加载 */
  onClick: () => unknown
  danger?: boolean
  disabled?: boolean
  /** 执行前确认，type 缺省时 danger 为 delete，否则为 normal */
  confirm?: Pick<ConfirmDialogProps, 'type' | 'title' | 'content' | 'okText' | 'countdown'>
}

interface RowActionsProps {
  /** 可写成 cond && {...}，假值被忽略 */
  actions: (RowAction | false | null | undefined)[]
  /** 最多直接显示几个，超出的收进“更多” */
  max?: number
}

// 与一行文字同高，不撑高所在的行
const linkClass = 'h-auto border-y-0 px-0'

const confirmType = ({ danger, confirm }: RowAction) =>
  confirm?.type ?? (danger ? 'delete' : 'normal')

function ActionButton({ action }: { action: RowAction }) {
  const { label, danger, disabled, confirm, onClick } = action
  const button = (
    <AppButton
      type="link"
      size="small"
      danger={danger}
      disabled={disabled}
      className={linkClass}
      onClick={confirm ? undefined : onClick}
    >
      {label}
    </AppButton>
  )
  if (!confirm) return button
  return (
    // 操作列靠近屏幕右边缘，向左展开
    <ConfirmDialog {...confirm} type={confirmType(action)} placement="topRight" onConfirm={onClick}>
      {button}
    </ConfirmDialog>
  )
}

/** 菜单项点击后菜单已收起，确认改用弹窗 */
function confirmInModal(action: RowAction) {
  const { label, confirm, onClick } = action
  if (!confirm) return onClick()
  const { title, content, okText, countdown } = confirm
  const type = confirmType(action)
  if (type === 'normal') {
    return confirmAction({ title: title ?? label, content, okText, onConfirm: onClick })
  }
  return confirmDelete({
    title: title ?? (type === 'danger' ? label : undefined),
    content,
    okText: okText ?? (type === 'danger' ? $gettext('Confirm') : undefined),
    countdown,
    onConfirm: onClick,
  })
}

/** 菜单项，危险操作与其它操作隔开 */
function toMenuItems(actions: RowAction[]): MenuProps['items'] {
  const first = actions.findIndex(({ danger }) => danger)
  return actions.flatMap(({ key, label, danger, disabled }, index) => [
    ...(index > 0 && index === first ? [{ type: 'divider' as const }] : []),
    { key, label, danger, disabled },
  ])
}

/** 表格操作列，手机上全部收进一个图标菜单 */
export default function RowActions({ actions, max = 3 }: RowActionsProps) {
  const { isMobile } = useResponsive()
  const [pending, run] = useAsyncPending()
  const items = actions.filter((action): action is RowAction => !!action)
  const direct = items.length > max ? max - 1 : items.length
  const visible = isMobile ? [] : items.slice(0, direct)
  const rest = items.slice(visible.length)

  return (
    // 较长的译文换行显示，不溢出表格
    <Flex wrap align="center" className="gap-x-4 max-md:justify-center">
      {visible.map((action) => (
        <ActionButton key={action.key} action={action} />
      ))}
      {rest.length > 0 && (
        <Dropdown
          trigger={['click']}
          menu={{
            items: toMenuItems(rest),
            onClick: ({ key }) => {
              const action = rest.find((item) => item.key === key)!
              // 有确认弹窗时加载态由弹窗显示
              if (action.confirm) void confirmInModal(action)
              else void run(action.onClick)
            },
          }}
        >
          {isMobile ? (
            <AppButton
              type="text"
              loading={pending}
              icon={<EllipsisOutlined />}
              aria-label={$gettext('Actions')}
            />
          ) : (
            <AppButton
              type="link"
              size="small"
              className={linkClass}
              loading={pending}
              icon={<DownOutlined />}
              iconPlacement="end"
            >
              {$gettext('More')}
            </AppButton>
          )}
        </Dropdown>
      )}
    </Flex>
  )
}
