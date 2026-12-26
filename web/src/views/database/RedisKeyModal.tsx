import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Form, Input, InputNumber, Select, Tag } from 'antd'

import database from '@/api/panel/database'
import CommonEditor from '@/components/common/CommonEditor'
import AppModal from '@/components/system/AppModal'
import FormGrid from '@/components/system/FormGrid'
import LoadState from '@/components/system/LoadState'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import { formatJSON, isJSON } from './json'

interface RedisKeyModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  serverId: number
  db: number
  /** 要编辑的键，不传为新建 */
  row?: any
}

export default function RedisKeyModal({ open, onOpenChange, row, ...props }: RedisKeyModalProps) {
  const handleClose = () => onOpenChange(false)

  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={
        row ? (
          <>
            {$gettext('Edit Key')} - {row.key} <Tag className="ms-1">{row.type}</Tag>
          </>
        ) : (
          `${$gettext('Create Key')} - DB${props.db}`
        )
      }
    >
      {row ? (
        <Content {...props} keyName={row.key} onClose={handleClose} />
      ) : (
        <KeyForm {...props} onClose={handleClose} />
      )}
    </AppModal>
  )
}

interface ContentProps {
  serverId: number
  db: number
  keyName: string
  onClose: () => void
}

function Content({ keyName, ...props }: ContentProps) {
  const { serverId, db } = props
  const { data, error, refetch } = useQuery({
    queryKey: ['database', 'redisKeyGet', serverId, db, keyName],
    queryFn: () => database.redisKeyGet(serverId, db, keyName),
  })
  if (!data) return <LoadState error={error} onRetry={refetch} />
  const value =
    data.type === 'string' || data.truncated ? data.value : prettify(JSON.parse(data.value))
  return <KeyForm {...props} initial={{ ...data, value }} />
}

const prettify = (value: object) => JSON.stringify(value, null, 2)

/** 新建时填入编辑器的格式示例，后端要求元素、分值和字段值都是字符串 */
const examples: Record<string, string> = {
  string: '',
  list: prettify(['value']),
  set: prettify(['member']),
  zset: prettify({ member: '1' }),
  hash: prettify({ field: 'value' }),
}

const matchesType = (type: string, text: string) => {
  if (!isJSON(text)) return false
  const value = JSON.parse(text)
  return (
    Array.isArray(value) === ['list', 'set'].includes(type) &&
    Object.values(value).every((item) => typeof item === 'string')
  )
}

const defaultModel = () => ({ key: '', value: '', type: 'string', ttl: -1 })

type KeyModel = ReturnType<typeof defaultModel>

interface KeyFormProps extends Omit<ContentProps, 'keyName'> {
  initial?: any
}

function KeyForm({ serverId, db, initial, onClose }: KeyFormProps) {
  const [form] = Form.useForm<KeyModel>()
  const type: string = Form.useWatch('type', { form, preserve: true }) ?? initial?.type ?? 'string'
  const value: string = Form.useWatch('value', form) ?? ''
  // 只看开头，编辑到一半时不来回切换语言
  const json = type !== 'string' || /^\s*[[{]/.test(value)
  // 值过长时后端不返回，表单须只读
  const truncated = !!initial?.truncated

  const handleTypeChange = (next: string) => {
    if (Object.values(examples).includes(value)) form.setFieldValue('value', examples[next])
  }

  const handleSubmit = async () => {
    const { key, value, type, ttl } = form.getFieldsValue(true)
    await database.redisKeySet({
      server_id: serverId,
      db,
      key,
      value: type === 'string' ? value : JSON.stringify(JSON.parse(value)),
      type,
      ttl: ttl > 0 ? ttl : 0,
    })
    void queryClient.invalidateQueries({ queryKey: ['database', 'redisData'] })
    message.success($gettext('Saved successfully'))
    onClose()
  }

  return (
    <Form
      form={form}
      layout="vertical"
      disabled={truncated}
      initialValues={initial ?? defaultModel()}
    >
      {!initial && (
        <FormGrid columns={2}>
          <Form.Item name="type" label={$gettext('Type')}>
            <Select
              options={[
                { label: 'String', value: 'string' },
                { label: 'List', value: 'list' },
                { label: 'Set', value: 'set' },
                { label: 'ZSet', value: 'zset' },
                { label: 'Hash', value: 'hash' },
              ]}
              onChange={handleTypeChange}
            />
          </Form.Item>
          <Form.Item name="key" label={$gettext('Key')} rules={[{ required: true }]}>
            <Input placeholder={$gettext('Enter key name')} />
          </Form.Item>
        </FormGrid>
      )}
      {truncated ? (
        <Alert
          showIcon
          type="warning"
          className="mb-6"
          title={$gettext('The value is too long to display and cannot be modified here')}
        />
      ) : (
        <Form.Item
          name="value"
          label={$gettext('Value')}
          validateDebounce={500}
          dependencies={['type']}
          rules={[
            { required: true },
            {
              validator: async (_, text: string) => {
                if (!text || type === 'string' || matchesType(type, text)) return
                const example = JSON.stringify(JSON.parse(examples[type]!))
                throw new Error(`${$gettext('Enter JSON value')}: ${example}`)
              },
            },
          ]}
        >
          <CommonEditor lang={json ? 'json' : 'plaintext'} height="40vh" />
        </Form.Item>
      )}
      <Form.Item name="ttl" label="TTL" extra={$gettext('-1 means no expiration')}>
        <InputNumber className="w-full" min={-1} suffix={$gettext('sec')} />
      </Form.Item>
      <ModalFooter
        okText={initial ? $gettext('Save') : $gettext('Create')}
        okButtonProps={{ disabled: truncated }}
        extra={
          json &&
          !truncated && (
            <Button
              disabled={!isJSON(value)}
              onClick={() => form.setFieldValue('value', formatJSON(value))}
            >
              {$gettext('Format JSON')}
            </Button>
          )
        }
        onOk={handleSubmit}
        onCancel={onClose}
      />
    </Form>
  )
}
