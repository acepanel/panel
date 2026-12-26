import { PlusOutlined } from '@ant-design/icons'
import { Button, Divider, Select, type SelectProps } from 'antd'
import { useState, type ComponentType } from 'react'

import { $gettext } from '@/utils/gettext'

interface AddableSelectProps extends Omit<SelectProps<any>, 'onChange' | 'open' | 'popupRender'> {
  /** 清空时为 null，多选时为空数组 */
  onChange?: (value: any) => void
  /** 新建弹窗，完成后选中新项 */
  modal: ComponentType<{
    open: boolean
    onOpenChange: (open: boolean) => void
    onCreated?: (id: number) => void
  }>
  addText?: string
}

/** 列表末尾可就地新建一项的下拉框 */
export default function AddableSelect({
  modal: CreateModal,
  addText = $gettext('Add'),
  onChange,
  ...props
}: AddableSelectProps) {
  const [listOpen, setListOpen] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)

  const handleAdd = () => {
    setListOpen(false)
    setCreateOpen(true)
  }

  const handleCreated = (id: number) =>
    onChange?.(props.mode === 'multiple' ? [...(props.value ?? []), id] : id)

  return (
    <>
      <Select
        {...props}
        onChange={(value) => onChange?.(value ?? null)}
        open={listOpen}
        onOpenChange={setListOpen}
        popupRender={(menu) => (
          <>
            {menu}
            <Divider className="my-1" />
            <Button
              block
              type="text"
              icon={<PlusOutlined />}
              className="justify-start"
              onClick={handleAdd}
            >
              {addText}
            </Button>
          </>
        )}
      />
      <CreateModal open={createOpen} onOpenChange={setCreateOpen} onCreated={handleCreated} />
    </>
  )
}
