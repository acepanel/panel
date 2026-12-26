import AddableSelect from '@/components/common/AddableSelect'
import LoadError from '@/components/system/LoadError'
import { $gettext } from '@/utils/gettext'

import ChannelModal from './ChannelModal'
import { useChannels } from './hooks/useChannels'

interface ChannelSelectProps {
  id?: string
  value?: number[]
  onChange?: (value: number[]) => void
  placeholder?: string
}

/** 停用的渠道不会发送，在名称后注明 */
export const channelLabel = ({ name, enabled }: any): string =>
  enabled ? name : `${name} (${$gettext('Disabled')})`

/** 通知渠道多选，可就地添加并选中 */
export default function ChannelSelect({ value = [], ...props }: ChannelSelectProps) {
  const { data = [], error, isPending, refetch } = useChannels()

  return (
    <AddableSelect
      {...props}
      mode="multiple"
      allowClear
      showSearch={{ optionFilterProp: 'label' }}
      loading={isPending}
      notFoundContent={error ? <LoadError error={error} onRetry={refetch} /> : undefined}
      value={value}
      options={
        isPending
          ? // 名称未知时不显示编号
            value.map((channel) => ({ label: '-', value: channel }))
          : data.map((channel) => ({ label: channelLabel(channel), value: channel.id }))
      }
      modal={ChannelModal}
      addText={$gettext('Add Channel')}
    />
  )
}
