import { Button, type ButtonProps } from 'antd'

import Popselect from '@/components/common/Popselect'
import { bus } from '@/utils/bus'
import { $gettext } from '@/utils/gettext'

/** 在列表里新建文件或文件夹 */
export default function NewButton({ type }: Pick<ButtonProps, 'type'>) {
  return (
    <Popselect
      options={[
        { label: $gettext('File'), value: 'file' },
        { label: $gettext('Folder'), value: 'folder' },
      ]}
      onChange={(value) => bus.emit('file:inline-create', value === 'folder')}
    >
      <Button type={type}>{$gettext('New')}</Button>
    </Popselect>
  )
}
