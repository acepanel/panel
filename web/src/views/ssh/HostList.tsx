import { Flex } from 'antd'
import clsx from 'clsx'
import type { ReactNode } from 'react'

import { $gettext } from '@/utils/gettext'

/** 面板本机，接口侧为 0 */
export const LOCAL_HOST_ID = -1

export interface Host {
  id: number
  name: string
  /** user@host:port，本机没有 */
  address?: string
  remark?: string
}

interface HostListProps {
  hosts: Host[]
  onSelect: (id: number) => void
  actions?: (host: Host) => ReactNode
  /** 每项各成一块，用于栅格 */
  tiles?: boolean
}

/** 主机列表，点击即连接 */
export default function HostList({ hosts, onSelect, actions, tiles }: HostListProps) {
  return hosts.map((host) => {
    const { id, name, address = $gettext('Bash session on this server'), remark } = host
    const detail = [address, remark].filter(Boolean).join(' · ')
    return (
      <Flex
        key={id}
        align="center"
        gap="small"
        className={clsx(
          'cursor-pointer rounded-md px-3 py-2 transition-colors hover:bg-bg-subtle',
          tiles && 'border border-border-default bg-bg-elevated',
        )}
        onClick={() => onSelect(id)}
      >
        <div className="min-w-0 flex-1">
          <a className="block truncate" title={name}>
            {name}
          </a>
          <div className="truncate text-xs text-text-secondary" title={detail}>
            {detail}
          </div>
        </div>
        {actions?.(host)}
      </Flex>
    )
  })
}
