import { DownOutlined, LockOutlined, PlusOutlined, SyncOutlined } from '@ant-design/icons'
import { useIsFetching, useQuery } from '@tanstack/react-query'
import { Badge, Button, Dropdown, Flex, Spin, Tag, Tooltip } from 'antd'
import { useState } from 'react'

import database, { type ServerConnection } from '@/api/panel/database'
import PtyTerminalModal from '@/components/common/PtyTerminalModal'
import DataTable, { type DataTableColumn } from '@/components/system/DataTable'
import { deleteAction } from '@/components/system/deleteAction'
import InlineInput from '@/components/system/InlineInput'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import TableToolbar from '@/components/system/TableToolbar'
import { usePagedTable } from '@/hooks/usePagedTable'
import { formatDateTime, wrapIPv6 } from '@/utils/common'
import { confirmAction } from '@/utils/confirm'
import { databaseFeatures } from '@/utils/database'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import ConfirmContent from './ConfirmContent'
import PasswordCell from './PasswordCell'
import ServerLabel from './ServerLabel'
import ServerModal from './ServerModal'

const listKey = ['database', 'serverList']
const statusKey = ['database', 'serverStatus']

function terminalDisabledReason({ type, tls, tls_skip_verify }: any) {
  if (!tls) return
  if (type === 'redis' && !tls_skip_verify) {
    return $gettext(
      'The Redis terminal is unavailable because redis-cli may not verify the TLS hostname.',
    )
  }
  if (type === 'clickhouse') {
    return $gettext(
      'The ClickHouse terminal requires a separate native TLS port. The panel uses the HTTPS port.',
    )
  }
}

const quote = (s: string) => `'${s.replaceAll("'", String.raw`'\''`)}'`

/** 连接服务器的命令，不支持的类型返回 undefined */
const terminalCommand = (server: ServerConnection & { type: string }) => {
  if (terminalDisabledReason(server)) return

  const { type, host, port, username, password, tls, tls_skip_verify: skipVerify } = server
  const hostname = quote(host.replace(/^\[(.*)\]$/, '$1'))
  const address = `${wrapIPv6(host)}:${port}`
  const ca =
    'ca=/etc/ssl/certs/ca-certificates.crt; [ -r "$ca" ] || ca=/etc/pki/tls/certs/ca-bundle.crt'
  switch (type) {
    case 'mysql': {
      const args = `-u${quote(username)} -p${quote(password)} -h${hostname} -P${port}`
      if (!tls) return `mysql ${args}`
      if (skipVerify) {
        return [
          'ssl=--ssl-mode=REQUIRED',
          'mysql --no-defaults --version | grep -qi MariaDB && ssl="--ssl --skip-ssl-verify-server-cert"',
          `mysql --no-defaults --protocol=TCP $ssl ${args}`,
        ].join('; ')
      }
      return [
        ca,
        // MariaDB 的 mysql 客户端没有 --ssl-mode
        'verify=--ssl-mode=VERIFY_IDENTITY',
        'mysql --no-defaults --version | grep -qi MariaDB && verify=--ssl-verify-server-cert',
        `mysql --no-defaults --protocol=TCP "$verify" --ssl-ca="$ca" ${args}`,
      ].join('; ')
    }
    case 'postgresql': {
      if (!tls && !password) return "su - postgres -c 'psql'"
      const verify = skipVerify
        ? 'PGSSLMODE=require'
        : `${ca}; PGSSLMODE=verify-full PGSSLROOTCERT="$ca"`
      const env = tls ? `${verify} PGGSSENCMODE=disable ` : ''
      return `${env}PGPASSWORD=${quote(password)} psql -U ${quote(username || 'postgres')} -h ${hostname} -p ${port}`
    }
    case 'redis':
      return `redis-cli ${tls ? '--tls --insecure ' : ''}-h ${hostname} -p ${port}${password ? ` -a ${quote(password)}` : ''}`
    case 'clickhouse':
      return `clickhouse-client --host ${hostname} --port 9000 --user ${quote(username)} --password ${quote(password)}`
    case 'mongodb': {
      const auth = username
        ? `${encodeURIComponent(username)}:${encodeURIComponent(password)}@`
        : ''
      const insecure = skipVerify ? '--tlsAllowInvalidCertificates --tlsAllowInvalidHostnames ' : ''
      return `mongosh ${tls ? `--tls ${insecure}` : ''}${quote(`mongodb://${auth}${address}/admin`)}`
    }
    case 'sqlite':
      return `sqlite3 ${quote(host)}`
    case 'elasticsearch':
      return `curl -q -sS ${tls && skipVerify ? '-k ' : ''}${quote(`${tls ? 'https' : 'http'}://${address}/_cat/indices?v`)}`
  }
}

interface ServerListProps {
  /** 全部服务器，列表自己分页读取 */
  servers: any[]
}

export default function ServerList({ servers }: ServerListProps) {
  const [createOpen, setCreateOpen] = useState(false)
  const [updateOpen, setUpdateOpen] = useState(false)
  const [updateServer, setUpdateServer] = useState<any>()
  const [terminalOpen, setTerminalOpen] = useState(false)
  const [terminal, setTerminal] = useState({ title: '', command: '', displayCommand: '' })
  const probing = useIsFetching({ queryKey: statusKey }) > 0

  const { items, loading, error, pagination } = usePagedTable({
    queryKey: listKey,
    queryFn: (page, pageSize) => muteAlert(() => database.serverList(page, pageSize)),
  })

  const handleUpdate = (row: any) => {
    setUpdateServer(row)
    setUpdateOpen(true)
  }

  const handleTerminal = (row: any) => {
    const command = terminalCommand(row)
    if (!command) {
      message.error($gettext('Unsupported database type'))
      return
    }
    setTerminal({
      title: `${databaseFeatures(row.type).label} - ${row.name}`,
      command,
      displayCommand: terminalCommand({ ...row, password: row.password && '******' })!,
    })
    setTerminalOpen(true)
  }

  const handleSync = ({ id, name }: any) =>
    confirmAction({
      title: $gettext('Confirm Sync'),
      content: (
        <ConfirmContent server={name}>
          {$gettext(
            'Are you sure you want to synchronize database users (excluding password) to the panel?',
          )}
        </ConfirmContent>
      ),
      onConfirm: async () => {
        await database.serverSync(id)
        void queryClient.invalidateQueries({ queryKey: ['database', 'userList'] })
        message.success($gettext('Synchronized successfully'))
      },
    })

  const handleRemark = async (id: number, remark: string) => {
    await database.serverRemark(id, remark)
    await queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Saved successfully'))
  }

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: listKey }),
      queryClient.invalidateQueries({ queryKey: statusKey }),
    ])

  const handleDelete = async (id: number) => {
    await database.serverDelete(id)
    void queryClient.invalidateQueries({ queryKey: listKey })
    message.success($gettext('Deleted successfully'))
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: $gettext('Name'),
      key: 'name',
      minWidth: 190,
      resizable: true,
      render: (_, row) => (
        <Flex align="center" gap="small">
          {/* 内置服务器的凭据随应用设置同步 */}
          {row.built_in ? (
            <ServerLabel type={row.type} name={row.name} />
          ) : (
            <a className="min-w-0" onClick={() => handleUpdate(row)}>
              <ServerLabel type={row.type} name={row.name} />
            </a>
          )}
          {row.tls && (
            <Tooltip title={terminalDisabledReason(row)}>
              <Tag color="green">{$gettext('TLS')}</Tag>
            </Tooltip>
          )}
          {row.built_in && (
            <Tooltip
              title={$gettext(
                'Built-in servers cannot be deleted. If you need to delete them, please uninstall the corresponding app',
              )}
            >
              <LockOutlined className="text-text-tertiary" />
            </Tooltip>
          )}
        </Flex>
      ),
    },
    {
      title: $gettext('Status'),
      key: 'status',
      width: 100,
      render: (_, row) => <ServerStatus id={row.id} />,
    },
    {
      title: $gettext('Host'),
      key: 'host',
      width: 155,
      ellipsis: true,
      render: (_, { type, host, port }) => (databaseFeatures(type).file ? host : `${host}:${port}`),
    },
    {
      title: $gettext('Username'),
      key: 'username',
      width: 110,
      ellipsis: true,
      render: (_, row) => row.username || '-',
    },
    {
      title: $gettext('Password'),
      key: 'password',
      width: 150,
      render: (_, row) => <PasswordCell value={row.password} />,
    },
    {
      title: $gettext('Remark'),
      key: 'remark',
      minWidth: 130,
      resizable: true,
      render: (_, row) => (
        <InlineInput value={row.remark} onSave={(remark) => handleRemark(row.id, remark)} />
      ),
    },
    {
      title: $gettext('Update Date'),
      key: 'updated_at',
      width: 120,
      render: (_, row) => (
        <Tooltip title={formatDateTime(row.updated_at)}>
          {formatDateTime(row.updated_at, 'YYYY-MM-DD')}
        </Tooltip>
      ),
    },
    {
      title: $gettext('Actions'),
      key: 'actions',
      width: 195,
      render: (_, row) => (
        <RowActions
          actions={[
            !row.built_in && {
              key: 'edit',
              label: $gettext('Edit'),
              onClick: () => handleUpdate(row),
            },
            {
              key: 'terminal',
              label: $gettext('Terminal'),
              disabled: !!terminalDisabledReason(row),
              onClick: () => handleTerminal(row),
            },
            !row.built_in &&
              deleteAction({
                name: row.name,
                countdown: 5,
                onClick: () => handleDelete(row.id),
              }),
          ]}
        />
      ),
    },
  ]

  const createButton = (
    <Button type="primary" icon={<PlusOutlined />} onClick={() => setCreateOpen(true)}>
      {$gettext('Add Server')}
    </Button>
  )

  return (
    <>
      <TableToolbar extra={<RefreshButton loading={loading || probing} onClick={refresh} />}>
        {createButton}
        <SyncButton
          servers={servers.filter(({ type }) => databaseFeatures(type).access !== '')}
          onSelect={handleSync}
        />
      </TableToolbar>
      {error ? (
        <LoadError error={error} onRetry={refresh} />
      ) : (
        <DataTable
          rowKey="id"
          loading={loading}
          columns={columns}
          dataSource={items}
          pagination={pagination}
          emptyAction={createButton}
        />
      )}
      <ServerModal open={createOpen} onOpenChange={setCreateOpen} />
      <ServerModal open={updateOpen} onOpenChange={setUpdateOpen} server={updateServer} />
      <PtyTerminalModal open={terminalOpen} onOpenChange={setTerminalOpen} {...terminal} />
    </>
  )
}

interface SyncButtonProps {
  /** 能同步用户的服务器，多于一个时下拉选择 */
  servers: any[]
  onSelect: (server: any) => void
}

function SyncButton({ servers, onSelect }: SyncButtonProps) {
  if (servers.length === 0) return null
  if (servers.length === 1) {
    return (
      <Button icon={<SyncOutlined />} onClick={() => onSelect(servers[0])}>
        {$gettext('Sync')}
      </Button>
    )
  }
  return (
    <Dropdown
      trigger={['click']}
      menu={{
        items: servers.map(({ id, type, name }) => ({
          key: id,
          label: <ServerLabel type={type} name={name} />,
        })),
        onClick: ({ key }) => onSelect(servers.find(({ id }) => id === Number(key))),
      }}
    >
      <Button icon={<SyncOutlined />}>
        {$gettext('Sync')}
        <DownOutlined className="text-xs" />
      </Button>
    </Dropdown>
  )
}

/** 连通性探测结果 */
function ServerStatus({ id }: { id: number }) {
  const { data, error, isFetching } = useQuery({
    queryKey: [...statusKey, id],
    queryFn: () => database.serverStatus(id),
  })
  if (!data && isFetching) return <Spin size="small" />
  if (data?.valid) return <Badge status="success" text={$gettext('Valid')} />
  return (
    <Tooltip title={error?.message ?? data?.error}>
      <Badge status="error" text={$gettext('Invalid')} />
    </Tooltip>
  )
}
