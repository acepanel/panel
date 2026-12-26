import { useQuery } from '@tanstack/react-query'
import { Alert, Form, Input } from 'antd'
import { useState } from 'react'

import home from '@/api/panel/home'
import website from '@/api/panel/website'
import AppModal from '@/components/system/AppModal'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'
import { notifyWebsiteCreated } from '@/utils/website'

import TypeField from './TypeField'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 列表当前筛选的类型 */
  type: string
}

export default function BulkCreateModal({ open, onOpenChange, type }: Props) {
  const [lastType, setLastType] = useState('proxy')

  return (
    <AppModal open={open} onOpenChange={onOpenChange} title={$gettext('Bulk Create Website')}>
      <BulkCreateForm
        defaultType={type === 'all' ? lastType : type}
        onTypeChange={setLastType}
        onClose={() => onOpenChange(false)}
      />
    </AppModal>
  )
}

const splitList = (value = '') =>
  value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)

/** 各列依次为名称、域名、端口、目录或代理目标、PHP 版本（仅 PHP）、备注 */
function toModel(type: string, [name = '', domains, listens, target = '', ...rest]: string[]) {
  // 未配置证书时不能监听 443
  const ports = splitList(listens).filter((port) => port !== '443')
  return {
    type,
    name,
    domains: splitList(domains),
    listens: ports.length > 0 ? ports : ['80'],
    path: type === 'proxy' ? '' : target,
    proxy: type === 'proxy' ? target : '',
    php: type === 'php' ? Number(rest[0]) || 0 : 0,
    remark: rest[type === 'php' ? 1 : 0] ?? '',
  }
}

/** 空行跳过，行号与文本框一致 */
const parseLines = (content: string) =>
  content
    .split('\n')
    .map((text, index) => ({
      text,
      line: index + 1,
      parts: text.split('|').map((part) => part.trim()),
    }))
    .filter(({ text }) => text.trim())

/** 列数足够，且名称、域名和代理目标已填 */
const isComplete = (type: string, parts: string[]) => {
  const { name, domains, proxy } = toModel(type, parts)
  const columns = type === 'php' ? 5 : 4
  return parts.length >= columns && name && domains.length > 0 && (type !== 'proxy' || proxy)
}

interface Failure {
  title: string
  lines: { line: number; text: string; reason?: string }[]
}

interface BulkCreateFormProps {
  defaultType: string
  onTypeChange: (type: string) => void
  onClose: () => void
}

function BulkCreateForm({ defaultType, onTypeChange, onClose }: BulkCreateFormProps) {
  const [form] = Form.useForm<{ content: string }>()
  const [type, setType] = useState(defaultType)
  const [failure, setFailure] = useState<Failure>()
  const { data } = useQuery({
    queryKey: ['home', 'installedEnvironment'],
    queryFn: () => home.installedEnvironment(),
    enabled: type === 'php',
  })
  const versions: { label: string; value: number }[] = data?.php ?? []
  const php = versions[0]?.value ?? 84

  const formats: Record<string, string> = {
    proxy: $gettext('name|domain|port|proxy_target|remark'),
    php: $gettext('name|domain|port|path|php_version|remark'),
    static: $gettext('name|domain|port|path|remark'),
  }
  const examples: Record<string, string> = {
    proxy: `api|api.example.com|80|http://127.0.0.1:3000
app|app.example.com,www.example.com|80,8080|http://127.0.0.1:3001|App`,
    php: `blog|blog.example.com|80||${php}
shop|shop.example.com,www.example.com|80,8080|/data/shop/public|${php}|Shop`,
    static: `docs|docs.example.com|80|
home|example.com,www.example.com|80,8080|/data/home/public|Home`,
  }

  const handleSubmit = async () => {
    const rows = parseLines(form.getFieldValue('content'))
    // 全部格式正确才开始创建，避免改正后重复提交
    const invalid = rows.filter(({ parts }) => !isComplete(type, parts))
    if (invalid.length > 0) {
      setFailure({ title: $gettext('The format is incorrect, please check'), lines: invalid })
      return
    }

    const created: string[] = []
    const warnings = new Set<string>()
    const failed: { text: string; name: string; reason: string }[] = []
    const results = await Promise.allSettled(
      rows.map(({ parts }) => website.create(toModel(type, parts), { noAlert: true })),
    )
    rows.forEach(({ text, parts }, index) => {
      const name = parts[0]!
      const result = results[index]!
      if (result.status === 'rejected') {
        failed.push({ text, name, reason: (result.reason as Error).message })
        return
      }
      created.push(name)
      result.value.warnings?.forEach((warning: string) => warnings.add(warning))
    })
    void queryClient.invalidateQueries({ queryKey: ['website'] })
    if (warnings.size > 0) notifyWebsiteCreated(created.join(', '), [...warnings])
    else if (created.length > 0) {
      message.success($gettext('Success: %{ count }', { count: created.length }))
    }
    if (failed.length === 0) return onClose()

    // 只留下失败的行，改正后可直接再次创建
    form.setFieldValue('content', failed.map(({ text }) => text).join('\n'))
    setFailure({
      title: $gettext('Failed: %{ count }', { count: failed.length }),
      lines: failed.map(({ name, reason }, index) => ({ line: index + 1, text: name, reason })),
    })
  }

  return (
    <Form form={form} layout="vertical" initialValues={{ content: '' }}>
      <TypeField
        value={type}
        onChange={(value) => {
          setType(value)
          onTypeChange(value)
          setFailure(undefined)
        }}
      />
      {failure && (
        <Alert
          showIcon
          type="error"
          className="mb-4"
          title={failure.title}
          description={failure.lines.map(({ line, text, reason }) => (
            <div key={line} className="flex gap-3">
              <span className="shrink-0 tabular-nums">{$gettext('Line %{ line }', { line })}</span>
              <span className="min-w-0 wrap-anywhere whitespace-pre-wrap">
                {reason ? `${text}: ${reason}` : text}
              </span>
            </div>
          ))}
        />
      )}
      <Form.Item
        name="content"
        label={formats[type]}
        rules={[{ required: true, whitespace: true, message: $gettext('This field is required') }]}
        extra={
          <div className="mt-2 flex flex-col gap-1">
            <div>
              {$gettext(
                'Name: The name of the website, which will be displayed in the website list, must be unique.',
              )}
            </div>
            <div>
              {$gettext(
                'Domain: The domain name of the website, multiple domains can be separated by commas.',
              )}
            </div>
            <div>
              {$gettext(
                'Port: The port number of the website, multiple ports can be separated by commas.',
              )}
            </div>
            <div>
              {type === 'proxy'
                ? $gettext(
                    'Proxy Target: The target address for reverse proxy (e.g., http://127.0.0.1:3000).',
                  )
                : $gettext('Path: The path of the website, can be empty to use the default path.')}
            </div>
            {type === 'php' && (
              <div>
                {$gettext('PHP Version: %{ items }', {
                  items: versions.map(({ label, value }) => `${label}=${value}`).join(', ') || '-',
                })}
              </div>
            )}
            <div>{$gettext('Remark: The remark of the website, can be empty.')}</div>
          </div>
        }
      >
        <Input.TextArea autoSize={{ minRows: 8, maxRows: 15 }} placeholder={examples[type]} />
      </Form.Item>
      <ModalFooter okText={$gettext('Create')} onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}
