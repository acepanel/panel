import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useDebounce } from 'ahooks'
import { Button, Empty, Flex, Form, Input, Select } from 'antd'
import clsx from 'clsx'
import { useState } from 'react'

import website from '@/api/panel/website'
import AppButton from '@/components/system/AppButton'
import AppModal from '@/components/system/AppModal'
import AppSwitch from '@/components/system/AppSwitch'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import LoadState from '@/components/system/LoadState'
import StackedCell from '@/components/system/StackedCell'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'
import WebsiteEditModal from '@/views/website/EditModal'

import { ProxyFields, renderDescribed } from './fields'
import { createProxyWebsite, type ProxyWebsiteForm } from './proxyWebsite'

interface Project {
  id: number
  name: string
}

interface ProxyModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  project: Project
}

export default function ProxyModal({ open, onOpenChange, project }: ProxyModalProps) {
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsSite, setSettingsSite] = useState({ id: 0, name: '' })

  const handleSettings = ({ id, name }: any) => {
    setSettingsSite({ id, name })
    setSettingsOpen(true)
  }

  return (
    <>
      <AppModal
        open={open}
        onOpenChange={onOpenChange}
        size="lg"
        title={$gettext('Reverse Proxy - %{ name }', { name: project.name })}
      >
        <Content project={project} onSettings={handleSettings} />
      </AppModal>
      <WebsiteEditModal open={settingsOpen} onOpenChange={setSettingsOpen} site={settingsSite} />
    </>
  )
}

const listKey = ['website', 'list']

interface ContentProps {
  project: Project
  onSettings: (site: any) => void
}

function Content({ project, onSettings }: ContentProps) {
  const [mode, setMode] = useState<'detail' | 'create' | 'bind'>('detail')
  const [selectedId, setSelectedId] = useState<number>()

  const { data, error, refetch } = useQuery({
    queryKey: [...listKey, 'all', 1, 100, '', project.id],
    // 不限类型，绑定后改过类型的网站也要列出
    queryFn: () => muteAlert(() => website.list('all', 1, 100, '', project.id)),
  })
  if (!data) return <LoadState error={error} onRetry={refetch} />

  const list: any[] = data.items ?? []
  const current = list.find((item) => item.id === selectedId) ?? list[0]
  // 没有绑定网站时直接显示创建表单
  const view = mode === 'detail' && !current ? 'create' : mode

  const handleSelect = (id: number) => {
    setSelectedId(id)
    setMode('detail')
  }

  const handleCreated = async (name: string) => {
    // 创建后已触发重取，等待同一次请求
    const result = await refetch({ cancelRefetch: false })
    const created = result.data?.items?.find((item: any) => item.name === name)
    if (created) handleSelect(created.id)
  }

  return (
    <div className="flex gap-4 max-md:flex-col md:min-h-64">
      <div className="shrink-0 cus-scroll-y border-border-default max-md:max-h-60 md:max-h-[60vh] md:w-60 md:border-e md:pe-4">
        <Flex gap="small" className="mb-2">
          <Button className="flex-1" onClick={() => setMode('create')}>
            {$gettext('Create')}
          </Button>
          <Button className="flex-1" onClick={() => setMode('bind')}>
            {$gettext('Bind')}
          </Button>
        </Flex>
        {list.map((item) => (
          <SiteItem
            key={item.id}
            site={item}
            active={view === 'detail' && item.id === current.id}
            onClick={() => handleSelect(item.id)}
          />
        ))}
        {list.length === 0 && <Empty description={$gettext('No reverse proxy website bound')} />}
      </div>
      <div className="min-w-0 flex-1">
        {view === 'create' && (
          <CreateForm
            project={project}
            // 网站名不能重复
            name={list.length ? `${project.name}-${list.length + 1}` : project.name}
            onCreated={handleCreated}
          />
        )}
        {view === 'bind' && <BindForm projectId={project.id} onBound={handleSelect} />}
        {view === 'detail' && (
          <Detail key={current.id} site={current} onSettings={() => onSettings(current)} />
        )}
      </div>
    </div>
  )
}

interface SiteItemProps {
  site: any
  active: boolean
  onClick: () => void
}

function SiteItem({ site, active, onClick }: SiteItemProps) {
  const domain = site.domains?.[0]

  const handleStatus = async (status: boolean) => {
    await website.status(site.id, status)
    await queryClient.invalidateQueries({ queryKey: listKey })
    message.success(status ? $gettext('Started successfully') : $gettext('Stopped successfully'))
  }

  return (
    <Flex
      align="center"
      gap="small"
      className={clsx(
        'cursor-pointer rounded-md px-3 py-2 transition-colors',
        active
          ? 'bg-[var(--ant-control-item-bg-active)]'
          : 'hover:bg-[var(--ant-control-item-bg-hover)]',
      )}
      onClick={onClick}
    >
      <div className="min-w-0 flex-1">
        <StackedCell note={domain || '-'}>{site.name}</StackedCell>
      </div>
      <AppSwitch
        size="small"
        value={site.status}
        onClick={(_, e) => e.stopPropagation()}
        onChange={handleStatus}
      />
    </Flex>
  )
}

interface CreateFormProps {
  project: Project
  /** 缺省的网站名 */
  name: string
  onCreated: (name: string) => Promise<void>
}

function CreateForm({ project, name, onCreated }: CreateFormProps) {
  const [form] = Form.useForm()

  const handleCreate = async () => {
    const values = await form.validateFields()
    if (await createProxyWebsite(project, values.name, values.proxy)) await onCreated(values.name)
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={{ name, proxy: { domains: [], port: null } }}
    >
      <Form.Item name="name" label={$gettext('Name')} rules={[{ required: true }]}>
        <Input />
      </Form.Item>
      <ProxyFields />
      <Flex justify="end">
        <AppButton type="primary" htmlType="submit" onClick={handleCreate}>
          {$gettext('Create')}
        </AppButton>
      </Flex>
    </Form>
  )
}

interface BindFormProps {
  projectId: number
  onBound: (id: number) => void
}

function BindForm({ projectId, onBound }: BindFormProps) {
  const [id, setId] = useState<number>()
  const [keyword, setKeyword] = useState('')
  const debounced = useDebounce(keyword, { wait: 300 })

  const { data, isFetching } = useQuery({
    queryKey: [...listKey, 'proxy', 1, 20, debounced],
    queryFn: () => website.list('proxy', 1, 20, debounced),
    placeholderData: keepPreviousData,
  })
  const options = (data?.items ?? [])
    .filter((item: any) => item.project_id !== projectId)
    .map((item: any) => ({
      label: item.name,
      value: item.id,
      disabled: item.project_id !== 0,
      description: item.project_id
        ? $gettext('Bound to another project')
        : (item.domains || []).join(', '),
    }))

  const handleBind = async () => {
    if (!id) return
    await website.updateProject(id, projectId)
    await queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Bound successfully'))
    onBound(id)
  }

  return (
    <Form layout="vertical">
      <Form.Item
        label={$gettext('Website')}
        extra={$gettext('Only reverse proxy websites not bound to other projects can be bound')}
      >
        <Select
          value={id}
          onChange={setId}
          options={options}
          loading={isFetching}
          showSearch={{ filterOption: false, onSearch: setKeyword }}
          optionRender={renderDescribed}
          placeholder={$gettext('Search by name or remark')}
        />
      </Form.Item>
      <Flex justify="end">
        <AppButton type="primary" disabled={!id} onClick={handleBind}>
          {$gettext('Bind')}
        </AppButton>
      </Flex>
    </Form>
  )
}

interface DetailProps {
  site: any
  onSettings: () => void
}

function Detail({ site, onSettings }: DetailProps) {
  // 键与完整设置弹窗的不同，打开它时不会重取而丢掉此处的填写
  const { data, error, dataUpdatedAt, refetch } = useQuery({
    queryKey: ['website', 'config', site.id, 'quick'],
    queryFn: () => muteAlert(() => website.config(site.id)),
  })

  // 重新读取后按新数据重建表单
  return (
    <DetailForm
      key={dataUpdatedAt}
      site={site}
      setting={data}
      error={error}
      onRetry={refetch}
      onSettings={onSettings}
    />
  )
}

// 仅根路径代理到本机端口时支持快捷改端口
const LOCAL_PASS = /^(https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])):(\d+)\/?$/

interface DetailFormProps extends DetailProps {
  /** 读取完成前为空 */
  setting?: any
  error: Error | null
  onRetry: () => unknown
}

function DetailForm({ site, setting, error, onRetry, onSettings }: DetailFormProps) {
  const [form] = Form.useForm<{ proxy: ProxyWebsiteForm }>()
  const rootProxy = setting?.proxies?.find(
    (proxy: any) => proxy.location.replace(/^(\^~|=)\s*/, '') === '/',
  )
  const localPass = rootProxy?.pass.match(LOCAL_PASS)

  const handleSave = async () => {
    const { proxy: values } = await form.validateFields()
    const domains = values.domains.filter((domain) => domain.trim() !== '')
    const proxies = localPass
      ? setting.proxies.map((proxy: any) =>
          proxy === rootProxy ? { ...proxy, pass: `${localPass[1]}:${values.port}` } : proxy,
        )
      : setting.proxies

    await website.saveConfig(site.id, { ...setting, domains, proxies })
    void queryClient.invalidateQueries({ queryKey: ['website'] })
    message.success($gettext('Saved successfully'))
  }

  const handleUnbind = async () => {
    await website.updateProject(site.id, 0)
    void queryClient.invalidateQueries({ queryKey: ['website'] })
    message.success($gettext('Unbound successfully'))
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={{
        proxy: {
          domains: setting?.domains ?? [],
          port: localPass ? Number(localPass[2]) : null,
        },
      }}
    >
      {setting ? (
        <ProxyFields
          portLocked={
            localPass
              ? undefined
              : $gettext(
                  'The root path does not proxy to a local port, please modify it in full settings',
                )
          }
        />
      ) : (
        <div className="mb-6">
          <LoadState error={error} onRetry={onRetry} />
        </div>
      )}
      <Flex wrap justify="end" gap="small">
        <ConfirmDialog
          content={$gettext(
            'Unbind website %{ name } from this project? The website will be kept.',
            { name: site.name },
          )}
          onConfirm={handleUnbind}
        >
          <AppButton>{$gettext('Unbind')}</AppButton>
        </ConfirmDialog>
        <Button onClick={onSettings}>{$gettext('Full Settings')}</Button>
        <AppButton type="primary" htmlType="submit" disabled={!setting} onClick={handleSave}>
          {$gettext('Save')}
        </AppButton>
      </Flex>
    </Form>
  )
}
