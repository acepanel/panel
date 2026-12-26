import { Select } from 'antd'

import { serverLabel } from './helpers'

interface ServerSelectProps {
  servers: any[]
  value: number
  onChange: (id: number) => void
}

/** 数据浏览页工具栏里的服务器选择 */
export default function ServerSelect({ servers, value, onChange }: ServerSelectProps) {
  return (
    <Select
      className="md:w-70"
      value={value}
      options={servers.map((server) => ({ label: serverLabel(server), value: server.id }))}
      onChange={onChange}
    />
  )
}
