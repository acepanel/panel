import { ProfileOutlined } from '@ant-design/icons'
import { Badge, Empty, Flex, Select, Splitter, Typography } from 'antd'
import clsx from 'clsx'

import task from '@/api/panel/task'
import AppButton from '@/components/system/AppButton'
import { usePx } from '@/design/scale'
import { useResponsive } from '@/hooks/useResponsive'
import type { QueueTask } from '@/stores'
import { confirmAction } from '@/utils/confirm'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'
import { taskStatusMeta } from '@/utils/task'

import DraggableWindow from './DraggableWindow'
import RealtimeLog from './RealtimeLog'

interface TaskWindowProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  minimized: boolean
  onMinimizedChange: (minimized: boolean) => void
  tasks: QueueTask[]
  /** 手动选中的任务，缺省跟随正在执行的 */
  selectedId?: number
  onSelect: (id: number) => void
  title: string
  emptyText?: string
}

const isActive = ({ status }: QueueTask) => status === 'waiting' || status === 'running'

export default function TaskWindow({
  tasks,
  selectedId,
  onSelect,
  emptyText,
  ...props
}: TaskWindowProps) {
  const { isMobile } = useResponsive()
  const px = usePx()

  const current =
    tasks.find(({ id }) => id === selectedId) ??
    tasks.find(({ status }) => status === 'running') ??
    tasks[0]

  const statusMeta = taskStatusMeta()

  const handleCancel = async ({ id, name }: QueueTask) => {
    const ok = await confirmAction({
      title: $gettext('Cancel Task'),
      content: $gettext('Are you sure you want to cancel task %{ name }?', { name }),
      onConfirm: () => task.cancel(id),
    })
    if (!ok) return
    void queryClient.invalidateQueries({ queryKey: ['task'] })
    message.success($gettext('Canceled successfully'))
  }

  const renderDetail = () => (
    <Flex vertical gap="small" className="size-full p-3">
      {isMobile && tasks.length > 1 && (
        <Select
          value={current?.id}
          options={tasks.map(({ id, name, status }) => ({
            value: id,
            label: `${name} - ${statusMeta[status].text}`,
          }))}
          onChange={onSelect}
        />
      )}
      {current && (
        <Flex align="center" gap="small" className="min-h-8 shrink-0">
          <Typography.Text strong ellipsis={{ tooltip: current.name }} className="min-w-0">
            {current.name}
          </Typography.Text>
          <Badge {...statusMeta[current.status]} className="shrink-0" />
          {isActive(current) && (
            <AppButton
              danger
              size="small"
              className="ms-auto shrink-0"
              onClick={() => handleCancel(current)}
            >
              {$gettext('Cancel Task')}
            </AppButton>
          )}
        </Flex>
      )}
      {current?.log ? (
        <RealtimeLog path={current.log} className="min-h-0 flex-1" />
      ) : (
        <Empty
          description={current ? statusMeta[current.status].text : emptyText}
          className="m-auto"
        />
      )}
    </Flex>
  )

  return (
    <DraggableWindow
      {...props}
      icon={<ProfileOutlined />}
      defaultWidth={960}
      defaultHeight={560}
      minWidth={640}
      minHeight={360}
    >
      {isMobile || !tasks.length ? (
        renderDetail()
      ) : (
        <Splitter>
          <Splitter.Panel collapsible defaultSize={px(240)} min={px(160)} max="50%">
            <Flex vertical className="gap-1 p-2">
              {tasks.map((item) => (
                <Flex
                  vertical
                  key={item.id}
                  className={clsx(
                    'cursor-pointer rounded-md px-3 py-2 transition-colors',
                    item.id === current?.id ? 'bg-brand-subtle' : 'hover:bg-bg-subtle',
                  )}
                  onClick={() => onSelect(item.id)}
                >
                  <Typography.Text ellipsis={{ tooltip: item.name }}>{item.name}</Typography.Text>
                  <Badge {...statusMeta[item.status]} />
                </Flex>
              ))}
            </Flex>
          </Splitter.Panel>
          <Splitter.Panel>{renderDetail()}</Splitter.Panel>
        </Splitter>
      )}
    </DraggableWindow>
  )
}
