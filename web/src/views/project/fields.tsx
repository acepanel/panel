import { FileOutlined } from '@ant-design/icons'
import { Button, Flex, Form, Input, InputNumber, Space, Typography } from 'antd'
import { useState } from 'react'

import ListInput from '@/components/common/ListInput'
import PathSelector from '@/components/common/PathSelector'
import SuggestInput from '@/components/common/SuggestInput'
import FormGrid from '@/components/system/FormGrid'
import { $gettext } from '@/utils/gettext'
import { requiredList } from '@/utils/rules'

export interface CommandInputProps {
  id?: string
  value?: string
  onChange?: (value: string) => void
  /** 选择文件的起始目录 */
  path: string
  onSelect: (file: string) => void
}

/** 启动命令，也可在右侧选择文件来生成 */
export function CommandInput({ path, onChange, onSelect, ...props }: CommandInputProps) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <Space.Compact block>
        <Input
          {...props}
          placeholder={$gettext('e.g., php artisan serve, node app.js')}
          onChange={(e) => onChange?.(e.target.value)}
        />
        <Button
          icon={<FileOutlined />}
          title={$gettext('Select File')}
          onClick={() => setOpen(true)}
        />
      </Space.Compact>
      <PathSelector
        open={open}
        onOpenChange={setOpen}
        path={path}
        dir={false}
        onSelect={onSelect}
      />
    </>
  )
}

interface UserFieldProps {
  extra?: string
  placeholder?: string
}

export function UserField({
  extra,
  placeholder = $gettext('Select or enter user'),
}: UserFieldProps) {
  return (
    <Form.Item name="user" label={$gettext('Run User')} extra={extra}>
      <SuggestInput
        options={[{ value: 'www' }, { value: 'root' }, { value: 'nobody' }]}
        placeholder={placeholder}
      />
    </Form.Item>
  )
}

/** 反向代理网站的域名与端口，写入所在表单的 proxy，传 portLocked 时端口只读并显示该原因 */
export function ProxyFields({ portLocked }: { portLocked?: string }) {
  return (
    <FormGrid columns={2}>
      <Form.Item
        name={['proxy', 'domains']}
        label={$gettext('Domain')}
        rules={[requiredList($gettext('Please enter at least one domain'))]}
      >
        <ListInput min={1} placeholder="example.com" />
      </Form.Item>
      <Form.Item
        name={['proxy', 'port']}
        label={$gettext('Project Port')}
        rules={[{ required: !portLocked, message: $gettext('Please enter the project port') }]}
        extra={portLocked}
      >
        <InputNumber
          className="w-full"
          min={1}
          max={65535}
          disabled={!!portLocked}
          placeholder={$gettext('e.g., 3000')}
        />
      </Form.Item>
    </FormGrid>
  )
}

/** 名称后跟灰色说明的下拉选项 */
export const renderDescribed = ({ data }: { data: { label: string; description: string } }) => (
  <Flex align="center" gap="small">
    <span>{data.label}</span>
    <Typography.Text type="secondary" ellipsis className="text-xs">
      {data.description}
    </Typography.Text>
  </Flex>
)
