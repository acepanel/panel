import { useQuery } from '@tanstack/react-query'
import { Segmented, Tag } from 'antd'
import { useState } from 'react'

import php from '@/api/panel/environment/php'
import DataTable from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'
import RefreshButton from '@/components/system/RefreshButton'
import RowActions from '@/components/system/RowActions'
import SearchInput from '@/components/system/SearchInput'
import StackedCell from '@/components/system/StackedCell'
import TableToolbar from '@/components/system/TableToolbar'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { notifyTaskSubmitted } from '@/utils/task'

/** 已安装的在前，内置的在最后 */
const rank = ({ installed, builtin }: any) => (builtin ? 2 : installed ? 0 : 1)

export default function ModulesTab({ slug }: { slug: number }) {
  const [filter, setFilter] = useState('all')
  const [keyword, setKeyword] = useState('')
  const { data, error, isFetching, refetch } = useQuery<any[]>({
    queryKey: ['php', 'modules', slug],
    queryFn: () => muteAlert(() => php.modules(slug)),
  })
  const rows = (data ?? [])
    .filter(
      (row) =>
        (filter === 'all' || row.installed) &&
        [row.name, row.slug, row.description]
          .join(' ')
          .toLowerCase()
          .includes(keyword.toLowerCase()),
    )
    .toSorted((a, b) => rank(a) - rank(b))

  const handleInstall = async (module: string) => {
    await php.installModule(slug, module)
    notifyTaskSubmitted()
  }

  const handleUninstall = async (module: string) => {
    await php.uninstallModule(slug, module)
    notifyTaskSubmitted()
  }

  return (
    <>
      <TableToolbar
        extra={
          <>
            <Segmented
              options={[
                { label: $gettext('All'), value: 'all' },
                { label: $gettext('Installed'), value: 'installed' },
              ]}
              value={filter}
              onChange={setFilter}
            />
            <SearchInput onSearch={setKeyword} />
            <RefreshButton loading={isFetching} onClick={() => refetch()} />
          </>
        }
      />
      {error ? (
        <LoadError error={error} onRetry={refetch} />
      ) : (
        <DataTable<any>
          rowKey="slug"
          striped
          loading={isFetching}
          columns={[
            {
              title: $gettext('Name'),
              key: 'name',
              dataIndex: 'name',
              minWidth: 140,
              render: (name, { description }) => (
                <StackedCell note={description}>{name}</StackedCell>
              ),
            },
            {
              title: $gettext('Status'),
              key: 'installed',
              dataIndex: 'installed',
              width: 130,
              render: (installed, { builtin }) =>
                installed ? (
                  <Tag color="green">{builtin ? $gettext('Built-in') : $gettext('Installed')}</Tag>
                ) : (
                  <Tag>{$gettext('Not Installed')}</Tag>
                ),
            },
            {
              title: $gettext('Actions'),
              key: 'actions',
              width: 120,
              render: (_, row) =>
                !row.builtin && (
                  <RowActions
                    actions={[
                      row.installed
                        ? {
                            key: 'uninstall',
                            label: $gettext('Uninstall'),
                            danger: true,
                            confirm: {
                              title: $gettext('Confirm Uninstall'),
                              content: $gettext('Are you sure you want to uninstall %{ name }?', {
                                name: row.name,
                              }),
                              okText: $gettext('Uninstall'),
                            },
                            onClick: () => handleUninstall(row.slug),
                          }
                        : {
                            key: 'install',
                            label: $gettext('Install'),
                            confirm: {
                              title: $gettext('Confirm Install'),
                              content: $gettext('Are you sure you want to install %{ name }?', {
                                name: row.name,
                              }),
                              okText: $gettext('Install'),
                            },
                            onClick: () => handleInstall(row.slug),
                          },
                    ]}
                  />
                ),
            },
          ]}
          dataSource={rows}
        />
      )}
    </>
  )
}
