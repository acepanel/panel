import { useQuery } from '@tanstack/react-query'
import { Form, Input, Select } from 'antd'

import container from '@/api/panel/container'
import SuggestInput from '@/components/common/SuggestInput'
import FormGrid from '@/components/system/FormGrid'
import { $gettext } from '@/utils/gettext'
import { toOptions } from '@/utils/options'

import { format, required } from './rules'

interface BasicFieldsProps {
  networks: string[]
  /** 新建时直接输入镜像 */
  autoFocus: boolean
}

export default function BasicFields({ networks, autoFocus }: BasicFieldsProps) {
  const { data: images } = useQuery({
    queryKey: ['container', 'imageList', 1, 1000],
    queryFn: () => container.imageList(1, 1000),
  })
  const tags: string[] = (images?.items ?? []).flatMap((image: any) => image.repo_tags ?? [])

  return (
    <FormGrid columns={2}>
      <Form.Item
        name="image"
        label={$gettext('Image')}
        // 打开时已聚焦，移开不算漏填
        validateTrigger="onChange"
        rules={[required($gettext('Please enter image name'))]}
      >
        <SuggestInput
          filter
          autoFocus={autoFocus}
          options={tags.map((value) => ({ value }))}
          placeholder={$gettext('e.g., nginx, mysql:8.4, your_username/your_image:tag')}
        />
      </Form.Item>
      <Form.Item
        name="name"
        label={$gettext('Container Name')}
        extra={$gettext('Optional, auto-generated if empty')}
        rules={[format((name) => /^[a-zA-Z0-9][\w.-]+$/.test(name), $gettext('Invalid name'))]}
      >
        <Input />
      </Form.Item>
      <RestartPolicy />
      <Form.Item name="network" label={$gettext('Network')}>
        <Select placeholder={$gettext('Select network')} options={toOptions(networks)} />
      </Form.Item>
    </FormGrid>
  )
}

function RestartPolicy() {
  const autoRemove = Form.useWatch('auto_remove')

  return (
    <Form.Item
      name="restart_policy"
      label={$gettext('Restart Policy')}
      getValueProps={(value: string) => ({ value: autoRemove ? 'no' : value })}
      extra={
        autoRemove && $gettext('Containers with auto remove enabled cannot restart automatically')
      }
    >
      <Select
        disabled={autoRemove}
        placeholder={$gettext('Select restart policy')}
        options={[
          { label: $gettext('None'), value: 'no' },
          { label: $gettext('Always'), value: 'always' },
          { label: $gettext('On failure (default 5 retries)'), value: 'on-failure' },
          { label: $gettext('Unless stopped'), value: 'unless-stopped' },
        ]}
      />
    </Form.Item>
  )
}
