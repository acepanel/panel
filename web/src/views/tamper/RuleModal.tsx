import { useQuery } from '@tanstack/react-query'
import { Form, Input, Select, Switch } from 'antd'

import tamper from '@/api/panel/tamper'
import { fetchWebsites } from '@/api/panel/website'
import ListInput from '@/components/common/ListInput'
import PathPicker from '@/components/common/PathPicker'
import AppModal from '@/components/system/AppModal'
import FormGrid from '@/components/system/FormGrid'
import LoadError from '@/components/system/LoadError'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

export interface Rule {
  id: number
  name: string
  path: string
  /** 空为全部文件 */
  exts: string[] | null
  excludes: string[] | null
  enabled: boolean
}

interface RuleModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 编辑时传入的列表行 */
  rule?: Rule
}

export default function RuleModal({ open, onOpenChange, rule }: RuleModalProps) {
  return (
    <AppModal
      size="sm"
      open={open}
      onOpenChange={onOpenChange}
      title={rule ? `${$gettext('Edit Rule')} - ${rule.name}` : $gettext('Add Rule')}
    >
      <RuleForm rule={rule} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

/** 列表行转为提交的字段 */
export const fromRule = (rule: Rule) => ({
  name: rule.name,
  path: rule.path,
  exts: rule.exts ?? [],
  excludes: rule.excludes ?? [],
  enabled: rule.enabled,
})

type Model = ReturnType<typeof fromRule>

const defaultModel = (): Model => ({
  name: '',
  path: '',
  exts: ['php', 'html', 'htm', 'js'],
  excludes: [],
  enabled: true,
})

function RuleForm({ rule, onClose }: { rule?: Rule; onClose: () => void }) {
  const [form] = Form.useForm<Model>()

  const handleSubmit = async () => {
    const values: Model = form.getFieldsValue(true)
    const data = {
      ...values,
      exts: values.exts.filter(Boolean),
      excludes: values.excludes.filter(Boolean),
    }
    if (rule) await tamper.updateRule(rule.id, data)
    else await tamper.createRule(data)
    void queryClient.invalidateQueries({ queryKey: ['tamper'] })
    message.success($gettext('Saved successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={rule ? fromRule(rule) : defaultModel()}>
      <FormGrid columns={rule ? 1 : 2}>
        {!rule && <WebsiteSelect />}
        <Form.Item
          name="name"
          label={$gettext('Name')}
          rules={[{ required: true }]}
          extra={$gettext('Rule identifier, usually the website name')}
        >
          <Input disabled={!!rule} />
        </Form.Item>
      </FormGrid>
      <Form.Item name="path" label={$gettext('Protected Directory')} rules={[{ required: true }]}>
        <PathPicker dir fallback="/opt/ace/sites" placeholder="/opt/ace/sites/example" />
      </Form.Item>
      <FormGrid columns={2}>
        <Form.Item name="exts" label={$gettext('Protected Extensions')}>
          <ListInput placeholder="php" />
        </Form.Item>
        <Form.Item name="excludes" label={$gettext('Exclude Paths')}>
          {/* 路径可含空格 */}
          <ListInput placeholder="cache" separator={/\n/} />
        </Form.Item>
      </FormGrid>
      <div className="-mt-4 mb-6 text-text-tertiary">
        {$gettext(
          'Leave extensions empty to protect all files (directories become append-only). Excludes accept a path segment name (e.g. cache) or an absolute path.',
        )}
      </div>
      <Form.Item name="enabled" label={$gettext('Enabled')}>
        <Switch />
      </Form.Item>
      <ModalFooter
        okText={rule ? $gettext('Save') : $gettext('Add')}
        onOk={handleSubmit}
        onCancel={onClose}
      />
    </Form>
  )
}

/** 选中网站后填入名称和目录，自身不提交 */
function WebsiteSelect() {
  const form = Form.useFormInstance<Model>()
  const { data, error, isPending, refetch } = useQuery({
    queryKey: ['website', 'fetchWebsites'],
    queryFn: () => muteAlert(() => fetchWebsites()),
  })

  const handleSelect = (name?: string) => {
    const site = data?.find((item) => item.name === name)
    if (site) form.setFieldsValue({ name: site.name, path: site.path })
  }

  return (
    <Form.Item
      label={$gettext('Quick Select Website')}
      extra={$gettext('Pick a website to fill name and path')}
    >
      <Select
        allowClear
        showSearch={{ optionFilterProp: 'label' }}
        loading={isPending}
        notFoundContent={error ? <LoadError error={error} onRetry={refetch} /> : undefined}
        options={data?.map(({ name }) => ({ label: name, value: name }))}
        onChange={handleSelect}
      />
    </Form.Item>
  )
}
