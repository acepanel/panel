import container from '@/api/panel/container'
import { $gettext } from '@/utils/gettext'

export interface ContainerAction {
  key: string
  label: string
  request: (id: string) => Promise<unknown>
  success: string
}

export const containerActions = (): ContainerAction[] => [
  {
    key: 'start',
    label: $gettext('Start'),
    request: container.containerStart,
    success: $gettext('Start successful'),
  },
  {
    key: 'stop',
    label: $gettext('Stop'),
    request: container.containerStop,
    success: $gettext('Stop successful'),
  },
  {
    key: 'restart',
    label: $gettext('Restart'),
    request: container.containerRestart,
    success: $gettext('Restart successful'),
  },
  {
    key: 'pause',
    label: $gettext('Pause'),
    request: container.containerPause,
    success: $gettext('Pause successful'),
  },
  {
    key: 'unpause',
    label: $gettext('Resume'),
    request: container.containerUnpause,
    success: $gettext('Resume successful'),
  },
  {
    key: 'forceStop',
    label: $gettext('Force Stop'),
    request: container.containerKill,
    success: $gettext('Force stop successful'),
  },
]

export const deleteAction = (): ContainerAction => ({
  key: 'delete',
  label: $gettext('Delete'),
  request: container.containerRemove,
  success: $gettext('Deleted successfully'),
})

/** 各状态可用的动作，其余状态只能启动 */
const availableKeys: Record<string, string[]> = {
  running: ['stop', 'restart', 'pause', 'forceStop'],
  restarting: ['stop'],
  paused: ['unpause'],
}

export const availableActions = (state: string) => {
  const keys = availableKeys[state] ?? ['start']
  return containerActions().filter(({ key }) => keys.includes(key))
}

export const needsConfirm = ({ key }: ContainerAction) => key === 'stop' || key === 'forceStop'
