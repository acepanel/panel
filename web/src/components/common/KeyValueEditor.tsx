import { DeleteOutlined, PlusOutlined } from '@ant-design/icons'
import { Button, Input } from 'antd'
import { useState } from 'react'

import { generateRandomString } from '@/utils/common'
import { $gettext } from '@/utils/gettext'

type KeyValue = Record<string, string>

interface Row {
  _id: string
  key: string
  value: string
}

interface KeyValueEditorProps {
  id?: string
  value?: KeyValue | null
  onChange?: (value: KeyValue) => void
  keyPlaceholder?: string
  valuePlaceholder?: string
  addButtonText?: string
  /** 仅用于显示 */
  separator?: string
  /** 值按密码输入 */
  password?: boolean
}

const toRows = (record?: KeyValue | null): Row[] =>
  Object.entries(record ?? {}).map(([key, value]) => ({ _id: generateRandomString(8), key, value }))

export default function KeyValueEditor({
  id,
  value,
  onChange,
  keyPlaceholder,
  valuePlaceholder,
  addButtonText,
  separator = '=',
  password = false,
}: KeyValueEditorProps) {
  // 对象会重排数字键，也存不下编辑中的空键，行的状态留在本地
  const [rows, setRows] = useState(() => toRows(value))
  const [synced, setSynced] = useState(value)
  const [addedId, setAddedId] = useState('')
  if (value !== synced) {
    setSynced(value)
    setRows(toRows(value))
  }

  const commit = (next: Row[]) => {
    const record = Object.fromEntries(
      next.filter((row) => row.key).map((row) => [row.key, row.value]),
    )
    setRows(next)
    setSynced(record)
    onChange?.(record)
  }

  const patch = (rowId: string, next: Partial<Row>) =>
    commit(rows.map((row) => (row._id === rowId ? { ...row, ...next } : row)))

  const isKeyUsed = (key: string, exceptId?: string) =>
    rows.some((row) => row.key === key && row._id !== exceptId)

  const handleAdd = () => {
    const _id = generateRandomString(8)
    setAddedId(_id)
    commit([...rows, { _id, key: '', value: '' }])
  }

  const renderValue = (row: Row) => {
    const props = {
      className: 'min-w-0 flex-1',
      value: row.value,
      placeholder: valuePlaceholder ?? $gettext('Value'),
      onChange: (e: { target: { value: string } }) => patch(row._id, { value: e.target.value }),
    }
    return password ? (
      <Input.Password {...props} autoComplete="new-password" />
    ) : (
      <Input {...props} />
    )
  }

  return (
    <div id={id} className="flex w-full flex-col gap-2">
      {rows.map((row) => (
        // 手机上键独占一行，组间加大间距以区分归属
        <div key={row._id} className="flex flex-wrap items-center gap-2 max-md:pb-2">
          <Input
            autoFocus={row._id === addedId}
            className="min-w-0 flex-1 max-md:basis-full"
            value={row.key}
            // 重复或只填了值的行不会保存
            status={(row.key ? isKeyUsed(row.key, row._id) : row.value) ? 'error' : undefined}
            placeholder={keyPlaceholder ?? $gettext('Key')}
            onChange={(e) => patch(row._id, { key: e.target.value })}
          />
          {separator && <span className="max-md:hidden">{separator}</span>}
          {renderValue(row)}
          <Button
            type="text"
            icon={<DeleteOutlined />}
            title={$gettext('Remove')}
            onClick={() => commit(rows.filter((item) => item._id !== row._id))}
          />
        </div>
      ))}
      <Button type="dashed" block icon={<PlusOutlined />} onClick={handleAdd}>
        {addButtonText ?? $gettext('Add')}
      </Button>
    </div>
  )
}
