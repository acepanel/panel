import { useQuery } from '@tanstack/react-query'
import { Tag, Typography } from 'antd'

import openlitespeed from '@/api/apps/openlitespeed'
import AppSwitch from '@/components/system/AppSwitch'
import DataTable from '@/components/system/DataTable'
import LoadError from '@/components/system/LoadError'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

const queryKey = ['openlitespeed', 'php']

/** 各 PHP 版本的运行协议 */
export default function PHPView() {
  const { data, error, isFetching, refetch } = useQuery({
    queryKey,
    queryFn: () => muteAlert(() => openlitespeed.php()),
  })

  const handleChange = async (version: number, lsapi: boolean) => {
    await openlitespeed.setPHP(version, lsapi)
    await queryClient.invalidateQueries({ queryKey })
    message.success($gettext('Saved successfully'))
  }

  return (
    <>
      <Typography.Paragraph type="secondary">
        {$gettext(
          'LSAPI is the native protocol of OpenLiteSpeed and performs better than FastCGI. It requires the LSPHP binary shipped with the panel PHP; if it is not available, reinstall the PHP version first.',
        )}
      </Typography.Paragraph>
      {error ? (
        <LoadError error={error} onRetry={refetch} />
      ) : (
        <DataTable<any>
          rowKey="version"
          striped
          loading={isFetching}
          columns={[
            {
              title: $gettext('PHP Version'),
              key: 'version',
              dataIndex: 'version',
              minWidth: 115,
              render: (version) => `PHP ${String(version).replace(/(\d)(\d)/, '$1.$2')}`,
            },
            {
              title: 'LSPHP',
              key: 'lsphp',
              dataIndex: 'lsphp',
              minWidth: 120,
              render: (lsphp) => (
                <Tag color={lsphp ? 'green' : 'orange'}>
                  {lsphp ? $gettext('Available') : $gettext('Not Available')}
                </Tag>
              ),
            },
            {
              title: $gettext('Protocol'),
              key: 'lsapi',
              dataIndex: 'lsapi',
              minWidth: 105,
              render: (lsapi, { version, lsphp }) => (
                <AppSwitch
                  size="small"
                  value={lsapi}
                  disabled={!lsphp}
                  checkedChildren="LSAPI"
                  unCheckedChildren="FastCGI"
                  onChange={(checked) => handleChange(version, checked)}
                />
              ),
            },
          ]}
          dataSource={data ?? []}
        />
      )}
    </>
  )
}
