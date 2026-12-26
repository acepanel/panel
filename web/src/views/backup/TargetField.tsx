import { Form, Select } from 'antd'

import { $gettext } from '@/utils/gettext'

import { namedDatabaseTypes, type useBackupTargets } from './hooks/useBackupSources'

export interface TargetFieldProps {
  type: string
  targets: ReturnType<typeof useBackupTargets>
}

/** 备份或恢复的网站、数据库，整实例备份没有这一项 */
export default function TargetField({ type, targets }: TargetFieldProps) {
  if (type === 'website') {
    return (
      <Form.Item name="target" label={$gettext('Website')} rules={[{ required: true }]}>
        <Select
          showSearch={{ optionFilterProp: 'label' }}
          options={targets.websites}
          placeholder={$gettext('Select website')}
        />
      </Form.Item>
    )
  }
  if (!namedDatabaseTypes.includes(type)) return null
  return (
    <Form.Item name="target" label={$gettext('Database')} rules={[{ required: true }]}>
      <Select
        showSearch={{ optionFilterProp: 'label' }}
        options={targets.databases}
        loading={targets.databasesLoading}
        placeholder={$gettext('Select database')}
      />
    </Form.Item>
  )
}
