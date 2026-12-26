import { Collapse } from 'antd'
import type { ReactNode } from 'react'

import { $gettext } from '@/utils/gettext'

import HealthcheckFields from './HealthcheckFields'
import type { OptionGroup } from './model'
import NetworkFields from './NetworkFields'
import OtherFields from './OtherFields'
import ResourceFields from './ResourceFields'
import SecurityFields from './SecurityFields'
import StartupFields from './StartupFields'

interface OptionGroupsProps {
  value: OptionGroup[]
  onChange: (value: OptionGroup[]) => void
}

/** 不常用的参数，收起时同样参与校验 */
export default function OptionGroups({ value, onChange }: OptionGroupsProps) {
  const items: { key: OptionGroup; label: string; children: ReactNode }[] = [
    { key: 'network', label: $gettext('Network Configuration'), children: <NetworkFields /> },
    { key: 'startup', label: $gettext('Startup Commands'), children: <StartupFields /> },
    { key: 'resources', label: $gettext('Resource Limits'), children: <ResourceFields /> },
    { key: 'health', label: $gettext('Health Check'), children: <HealthcheckFields /> },
    { key: 'security', label: $gettext('Security'), children: <SecurityFields /> },
    { key: 'other', label: $gettext('Other'), children: <OtherFields /> },
  ]

  return (
    <Collapse
      activeKey={value}
      // 末尾的表单项自带下边距
      classNames={{ body: 'flow-root pb-0' }}
      onChange={(keys) => onChange(keys as OptionGroup[])}
      items={items.map((item) => ({ ...item, forceRender: true }))}
    />
  )
}
