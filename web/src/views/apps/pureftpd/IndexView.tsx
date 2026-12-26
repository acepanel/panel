import { PlusOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { Button, Flex, Form, Input } from 'antd'
import { useState } from 'react'

import pureftpd from '@/api/apps/pureftpd'
import ClearableLog from '@/components/common/ClearableLog'
import PasswordInput from '@/components/common/PasswordInput'
import PathPicker from '@/components/common/PathPicker'
import PortField from '@/components/common/PortField'
import ServiceStatus from '@/components/common/ServiceStatus'
import AppModal from '@/components/system/AppModal'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import FormSection from '@/components/system/FormSection'
import LoadError from '@/components/system/LoadError'
import LoadState from '@/components/system/LoadState'
import ModalFooter from '@/components/system/ModalFooter'
import PageContainer from '@/components/system/PageContainer'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import TableToolbar from '@/components/system/TableToolbar'
import { usePagedTable } from '@/hooks/usePagedTable'
import { usePageTab } from '@/hooks/usePageTab'
import { generateRandomString } from '@/utils/common'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { openInFiles } from '@/utils/navigation'
import { queryClient } from '@/utils/query'

import PureftpdConfigTuneView from './PureftpdConfigTuneView'

const listKey = ['pureftpd', 'list']
const portKey = ['pureftpd', 'port']

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('users')

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'users', label: $gettext('User Management') },
        { key: 'config-tune', label: $gettext('Parameter Tuning') },
        { key: 'logs', label: $gettext('Logs') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
    >
      {currentTab === 'users' && (
        <Flex vertical gap="medium">
          <ServiceStatus service="pure-ftpd" />
          <Users />
          <PortCard />
        </Flex>
      )}
      {currentTab === 'config-tune' && <PureftpdConfigTuneView />}
      {currentTab === 'logs' && <ClearableLog service="pure-ftpd" />}
    </PageContainer>
  )
}

function PortCard() {
  const { data, error, refetch } = useQuery({
    queryKey: portKey,
    queryFn: () => muteAlert(() => pureftpd.port()),
  })

  const handleSaved = () => {
    void queryClient.invalidateQueries({ queryKey: ['systemctl', 'status', 'pure-ftpd'] })
    return queryClient.invalidateQueries({ queryKey: portKey })
  }

  if (data === undefined) return <LoadState error={error} onRetry={refetch} />
  return (
    <FormSection>
      <PortField
        saved={data}
        tip={$gettext('Modify Pure-Ftpd listening port')}
        save={pureftpd.updatePort}
        onSaved={handleSaved}
        restart
      />
    </FormSection>
  )
}

function Users() {
  const [addOpen, setAddOpen] = useState(false)
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [username, setUsername] = useState('')

  const { items, loading, error, pagination, refresh } = usePagedTable({
    queryKey: listKey,
    queryFn: (page, pageSize) => muteAlert(() => pureftpd.list(page, pageSize)),
  })

  const handleChangePassword = (username: string) => {
    setUsername(username)
    setPasswordOpen(true)
  }

  const handleDelete = async (username: string) => {
    await pureftpd.delete(username)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Deleted successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Username'),
      key: 'username',
      dataIndex: 'username',
      minWidth: 150,
      resizable: true,
      ellipsis: true,
      render: (username) => <a onClick={() => handleChangePassword(username)}>{username}</a>,
    },
    {
      title: $gettext('Path'),
      key: 'path',
      dataIndex: 'path',
      minWidth: 200,
      resizable: true,
      ellipsis: true,
      // pure-pw 返回的目录带结尾斜杠
      render: (path) => <a onClick={() => openInFiles(path.replace(/(.)\/$/, '$1'))}>{path}</a>,
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 220,
      render: (_, row) => (
        <RowActions
          actions={[
            {
              key: 'password',
              label: $gettext('Change Password'),
              onClick: () => handleChangePassword(row.username),
            },
            deleteAction({ name: row.username, onClick: () => handleDelete(row.username) }),
          ]}
        />
      ),
    },
  ]

  const addButton = (
    <Button type="primary" icon={<PlusOutlined />} onClick={() => setAddOpen(true)}>
      {$gettext('Add User')}
    </Button>
  )

  return (
    <div>
      <TableToolbar extra={<RefreshButton loading={loading} onClick={refresh} />}>
        {addButton}
      </TableToolbar>
      {error ? (
        <LoadError error={error} onRetry={refresh} />
      ) : (
        <DataTable
          rowKey="username"
          striped
          loading={loading}
          columns={columns}
          dataSource={items}
          pagination={pagination}
          emptyAction={addButton}
        />
      )}
      <AppModal size="sm" open={addOpen} onOpenChange={setAddOpen} title={$gettext('Add User')}>
        <AddForm onClose={() => setAddOpen(false)} />
      </AppModal>
      <AppModal
        size="sm"
        open={passwordOpen}
        onOpenChange={setPasswordOpen}
        title={`${$gettext('Change Password')} - ${username}`}
      >
        <PasswordForm username={username} onClose={() => setPasswordOpen(false)} />
      </AppModal>
    </div>
  )
}

function AddForm({ onClose }: { onClose: () => void }) {
  const [form] = Form.useForm()

  const handleSubmit = async () => {
    const { username, password, path } = form.getFieldsValue(true)
    await pureftpd.add(username, password, path)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Added successfully'))
    onClose()
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={{ username: '', password: generateRandomString(16), path: '' }}
    >
      <Form.Item name="username" label={$gettext('Username')} rules={[{ required: true }]}>
        <Input autoComplete="off" placeholder={$gettext('Enter username')} />
      </Form.Item>
      <Form.Item name="password" label={$gettext('Password')} rules={[{ required: true }]}>
        <PasswordInput
          placeholder={$gettext(
            'It is recommended to use the generator to generate a random password',
          )}
        />
      </Form.Item>
      <Form.Item name="path" label={$gettext('Directory')} rules={[{ required: true }]}>
        <PathPicker
          dir
          fallback="/opt/ace/sites"
          placeholder={$gettext('Enter the directory authorized to the user')}
        />
      </Form.Item>
      <ModalFooter okText={$gettext('Add')} onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}

function PasswordForm({ username, onClose }: { username: string; onClose: () => void }) {
  const [form] = Form.useForm()

  const handleSubmit = async () => {
    await pureftpd.changePassword(username, form.getFieldValue('password'))
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Saved successfully'))
    onClose()
  }

  return (
    <Form form={form} layout="vertical" initialValues={{ password: generateRandomString(16) }}>
      <Form.Item name="password" label={$gettext('Password')} rules={[{ required: true }]}>
        <PasswordInput
          placeholder={$gettext(
            'It is recommended to use the generator to generate a random password',
          )}
        />
      </Form.Item>
      <ModalFooter onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}
