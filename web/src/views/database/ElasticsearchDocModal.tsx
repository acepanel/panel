import { useQuery } from '@tanstack/react-query'
import { Button, Form, Input } from 'antd'

import database from '@/api/panel/database'
import CommonEditor from '@/components/common/CommonEditor'
import AppModal from '@/components/system/AppModal'
import LoadState from '@/components/system/LoadState'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import { formatJSON, isJSON } from './json'

interface ElasticsearchDocModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  serverId: number
  index: string
  /** 要编辑的文档，不传为新建 */
  docId?: string
}

export default function ElasticsearchDocModal({
  open,
  onOpenChange,
  ...props
}: ElasticsearchDocModalProps) {
  const handleClose = () => onOpenChange(false)

  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={
        props.docId === undefined
          ? `${$gettext('Create Document')} - ${props.index}`
          : `${$gettext('Edit Document')} - ${props.index} / ${props.docId}`
      }
    >
      {props.docId === undefined ? (
        <DocForm {...props} onClose={handleClose} />
      ) : (
        <Content {...props} docId={props.docId} onClose={handleClose} />
      )}
    </AppModal>
  )
}

interface ContentProps {
  serverId: number
  index: string
  docId: string
  onClose: () => void
}

function Content({ docId, ...props }: ContentProps) {
  const { serverId, index } = props
  const { data, error, refetch } = useQuery({
    queryKey: ['database', 'esDocumentGet', serverId, index, docId],
    queryFn: () => database.esDocumentGet(serverId, index, docId),
  })
  if (!data) return <LoadState error={error} onRetry={refetch} />
  return <DocForm {...props} initial={{ id: data.id, body: formatJSON(data.source) }} />
}

interface Doc {
  id: string
  body: string
}

interface DocFormProps extends Omit<ContentProps, 'docId'> {
  initial?: Doc
}

function DocForm({ serverId, index, initial, onClose }: DocFormProps) {
  const [form] = Form.useForm<Doc>()
  const body: string = Form.useWatch('body', form) ?? ''

  const handleSubmit = async () => {
    const { id, body } = form.getFieldsValue(true)
    await database.esDocumentSet({ server_id: serverId, index, id: id || undefined, body })
    void queryClient.invalidateQueries({ queryKey: ['database', 'esData'] })
    message.success($gettext('Saved successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={initial ?? { id: '', body: '{\n  \n}' }}>
      {!initial && (
        <Form.Item name="id" label="ID">
          <Input placeholder={$gettext('Leave empty for auto-generated ID')} />
        </Form.Item>
      )}
      <Form.Item
        name="body"
        label={$gettext('Document (JSON)')}
        validateDebounce={500}
        rules={[
          {
            required: true,
            validator: async (_, text: string) => {
              if (!isJSON(text)) throw new Error($gettext('Enter JSON document'))
            },
          },
        ]}
      >
        <CommonEditor lang="json" height="50vh" />
      </Form.Item>
      <ModalFooter
        okText={initial ? $gettext('Save') : $gettext('Create')}
        extra={
          <Button
            disabled={!isJSON(body)}
            onClick={() => form.setFieldValue('body', formatJSON(body))}
          >
            {$gettext('Format JSON')}
          </Button>
        }
        onOk={handleSubmit}
        onCancel={onClose}
      />
    </Form>
  )
}
