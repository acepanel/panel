import { DatabaseOutlined } from '@ant-design/icons'
import { Flex } from 'antd'

import LocalIcon from '@/components/custom/LocalIcon'
import { databaseFeatures } from '@/utils/database'

/** 服务器名，前面是类型图标 */
export default function ServerLabel({ type, name }: { type: string; name: string }) {
  const { file, label } = databaseFeatures(type)

  return (
    <Flex align="center" gap="small" className="min-w-0">
      <span title={label} className="flex w-4 shrink-0 justify-center text-text-primary">
        {file ? <DatabaseOutlined /> : <LocalIcon type="app" name={type} size={16} />}
      </span>
      <span className="truncate" title={name}>
        {name}
      </span>
    </Flex>
  )
}
