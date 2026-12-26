import { Descriptions, Tag, Typography } from 'antd'

import AppModal from '@/components/system/AppModal'
import { $gettext } from '@/utils/gettext'

import type { FileInfo } from './types'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  fileInfo?: FileInfo
}

export default function PropertyModal({ open, onOpenChange, fileInfo }: Props) {
  const title = fileInfo
    ? $gettext('Properties - %{ name }', { name: fileInfo.name })
    : $gettext('Properties')

  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={title}
      mask={{ closable: true }}
    >
      {fileInfo && <Properties info={fileInfo} />}
    </AppModal>
  )
}

function Properties({ info }: { info: FileInfo }) {
  const yesNo = (value: boolean) => (value ? $gettext('Yes') : $gettext('No'))

  return (
    <Descriptions
      bordered
      size="small"
      column={{ xs: 1, md: 2 }}
      classNames={{ label: 'whitespace-nowrap', content: 'wrap-anywhere' }}
      items={[
        { key: 'name', label: $gettext('Name'), span: 'filled', children: info.name },
        {
          key: 'full',
          label: $gettext('Full Path'),
          span: 'filled',
          children: <Typography.Text copyable>{info.full}</Typography.Text>,
        },
        {
          key: 'type',
          label: $gettext('Type'),
          span: 'filled',
          children: (
            <>
              {info.dir ? $gettext('Directory') : $gettext('File')}
              {info.symlink && ` (${$gettext('Symlink')} -> ${info.link})`}
            </>
          ),
        },
        ...(info.dir ? [] : [{ key: 'size', label: $gettext('Size'), children: info.size }]),
        {
          key: 'mode',
          label: $gettext('Permission'),
          children: `${info.mode_str} (${info.mode})`,
        },
        {
          key: 'owner',
          label: $gettext('Owner'),
          children: `${info.owner} (UID: ${info.uid})`,
        },
        {
          key: 'group',
          label: $gettext('Group'),
          children: `${info.group} (GID: ${info.gid})`,
        },
        { key: 'modify', label: $gettext('Modification Time'), children: info.modify },
        { key: 'hidden', label: $gettext('Hidden'), children: yesNo(info.hidden) },
        {
          key: 'immutable',
          label: $gettext('Immutable'),
          children: info.immutable ? <Tag color="orange">{yesNo(true)}</Tag> : yesNo(false),
        },
      ]}
    />
  )
}
