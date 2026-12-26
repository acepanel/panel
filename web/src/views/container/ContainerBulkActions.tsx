import { DownOutlined } from '@ant-design/icons'
import { Dropdown, Space } from 'antd'

import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import { useAsyncPending } from '@/hooks/useAsyncPending'
import { useResponsive } from '@/hooks/useResponsive'
import { confirmAction } from '@/utils/confirm'
import { $gettext } from '@/utils/gettext'

import { containerActions, needsConfirm, type ContainerAction } from './containerActions'

interface ContainerBulkActionsProps {
  count: number
  onRun: (action: ContainerAction) => Promise<unknown>
}

/** 宽屏平铺，手机收进菜单 */
export default function ContainerBulkActions({ count, onRun }: ContainerBulkActionsProps) {
  const { isMobile } = useResponsive()
  const [pending, run] = useAsyncPending()
  const actions = containerActions()
  const stopText = $gettext('Are you sure you want to stop %{count} items?', { count })

  if (isMobile) {
    const handleClick = (action: ContainerAction) => {
      const onConfirm = () => onRun(action)
      if (!needsConfirm(action)) return run(onConfirm)
      const { label } = action
      return confirmAction({ title: label, content: stopText, okText: label, onConfirm })
    }

    return (
      <Dropdown
        trigger={['click']}
        disabled={pending}
        menu={{
          items: actions.map(({ key, label }) => ({ key, label })),
          onClick: ({ key }) => void handleClick(actions.find((item) => item.key === key)!),
        }}
      >
        <AppButton loading={pending} icon={<DownOutlined />} iconPlacement="end">
          {`${$gettext('Actions')} (${count})`}
        </AppButton>
      </Dropdown>
    )
  }

  return (
    <Space.Compact>
      {actions.map((action) =>
        needsConfirm(action) ? (
          <ConfirmDialog
            key={action.key}
            content={stopText}
            okText={action.label}
            onConfirm={() => onRun(action)}
          >
            <AppButton>{action.label}</AppButton>
          </ConfirmDialog>
        ) : (
          <AppButton key={action.key} onClick={() => onRun(action)}>
            {action.label}
          </AppButton>
        ),
      )}
    </Space.Compact>
  )
}
