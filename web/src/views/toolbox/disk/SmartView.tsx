import { useQuery } from '@tanstack/react-query'
import { Card, Empty, Flex, Select, Tag } from 'antd'
import { useState } from 'react'

import disk from '@/api/panel/toolbox-disk'
import DataTable from '@/components/system/DataTable'
import InfoList from '@/components/system/InfoList'
import LoadState from '@/components/system/LoadState'
import RefreshButton from '@/components/system/RefreshButton'
import { SubTabsExtra } from '@/components/system/SubTabs'
import { formatBytes } from '@/utils/file'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

interface SmartDisk {
  name: string
  model: string
  type: string
}

export default function SmartView() {
  const [selected, setSelected] = useState<string>()
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['toolbox-disk', 'smartDisks'],
    queryFn: () => muteAlert(() => disk.smartDisks()),
  })
  const disks: SmartDisk[] = data?.disks ?? []
  const device = selected ?? disks[0]?.name
  const info = useQuery({
    queryKey: ['toolbox-disk', 'smartInfo', device],
    queryFn: () => muteAlert(() => disk.smartInfo(device!)),
    enabled: !!device,
  })

  const handleRefresh = () => Promise.all([refetch(), device && info.refetch()])

  const content = () => {
    if (error || !data) return <LoadState error={error} onRetry={refetch} />
    if (!data.available) {
      return <Empty description={data.message || $gettext('SMART Not Available')} />
    }
    if (!device) return <Empty description={$gettext('No SMART-capable disks found')} />
    if (info.error || !info.data) return <LoadState error={info.error} onRetry={info.refetch} />
    return (
      <Flex vertical gap="medium">
        <HealthCard data={info.data} />
        <Card title={$gettext('SMART Attributes')}>
          <Attributes data={info.data} />
        </Card>
      </Flex>
    )
  }

  return (
    <>
      <SubTabsExtra>
        {device && (
          <Select
            className="md:w-80"
            options={disks.map(({ name, model }) => ({
              label: model ? `${name} (${model})` : name,
              value: name,
            }))}
            aria-label={$gettext('Select Disk')}
            value={device}
            onChange={setSelected}
          />
        )}
        <RefreshButton loading={isFetching || info.isFetching} onClick={handleRefresh} />
      </SubTabsExtra>
      {content()}
    </>
  )
}

const temperatureClass = (temperature: number) => {
  if (temperature <= 40) return undefined
  return temperature <= 50 ? 'text-warning' : 'text-error'
}

function HealthCard({ data }: { data: any }) {
  const nvme = data.nvme_smart_health_information_log
  const temperature = data.temperature?.current ?? nvme?.temperature
  const passed = data.smart_status?.passed

  return (
    <Card
      title={
        <Flex align="center" gap="small">
          {$gettext('Health Status')}
          {passed != null && (
            <Tag color={passed ? 'green' : 'red'} className="font-normal">
              {passed ? $gettext('PASSED') : $gettext('FAILED')}
            </Tag>
          )}
        </Flex>
      }
    >
      <InfoList
        // RAID 卡后的磁盘可能读不到任何信息
        fallback={<Empty description={$gettext('SMART Not Available')} />}
        items={[
          [
            $gettext('Temperature'),
            temperature != null && (
              <span className={temperatureClass(temperature)}>{temperature} °C</span>
            ),
          ],
          [$gettext('Model'), data.model_name],
          [$gettext('Serial Number'), data.serial_number],
          [$gettext('Firmware'), data.firmware_version],
          [
            $gettext('Capacity'),
            data.user_capacity?.bytes && formatBytes(data.user_capacity.bytes),
          ],
          [$gettext('Interface'), data.device_type?.name],
          [
            $gettext('Rotation Rate'),
            data.rotation_rate === 0 ? 'SSD' : data.rotation_rate && `${data.rotation_rate} RPM`,
          ],
          [
            $gettext('Power On Hours'),
            data.power_on_time?.hours != null && `${data.power_on_time.hours} h`,
          ],
          [$gettext('Power Cycle Count'), data.power_cycle_count],
          [
            $gettext('Percentage Used'),
            nvme?.percentage_used != null && `${nvme.percentage_used}%`,
          ],
          [
            $gettext('Data Read'),
            nvme?.data_units_read != null && formatBytes(nvme.data_units_read * 512000),
          ],
          [
            $gettext('Data Written'),
            nvme?.data_units_written != null && formatBytes(nvme.data_units_written * 512000),
          ],
        ]}
      />
    </Card>
  )
}

function Attributes({ data }: { data: any }) {
  const nvme = data.nvme_smart_health_information_log
  const ata: any[] = data.ata_smart_attributes?.table ?? []

  if (nvme) return <NvmeAttributes nvme={nvme} />
  if (ata.length > 0) return <AtaAttributes rows={ata} />
  return <Empty description={$gettext('No SMART attributes available')} />
}

// 重映射、待映射、无法修正的扇区，不为零说明已有坏道
const badSectorIds = [5, 197, 198]

function AtaAttributes({ rows }: { rows: any[] }) {
  return (
    <DataTable<any>
      rowKey="id"
      size="small"
      rowClassName={(row) => (row.when_failed ? 'text-error' : '')}
      columns={[
        { title: 'ID', key: 'id', dataIndex: 'id', width: 48 },
        {
          title: $gettext('Attribute'),
          key: 'name',
          dataIndex: 'name',
          minWidth: 180,
          ellipsis: true,
        },
        {
          title: $gettext('Status'),
          key: 'when_failed',
          width: 140,
          render: (_, row) =>
            row.when_failed ? <Tag color="red">{row.when_failed}</Tag> : <Tag>OK</Tag>,
        },
        { title: $gettext('Value'), key: 'value', dataIndex: 'value', align: 'end', width: 100 },
        { title: $gettext('Worst'), key: 'worst', dataIndex: 'worst', align: 'end', width: 100 },
        {
          title: $gettext('Threshold'),
          key: 'thresh',
          dataIndex: 'thresh',
          align: 'end',
          width: 110,
        },
        {
          title: $gettext('Raw Value'),
          key: 'raw',
          align: 'end',
          minWidth: 160,
          render: (_, { id, raw }) => (
            <span className={badSectorIds.includes(id) && raw?.value ? 'text-error' : undefined}>
              {raw?.string ?? raw?.value}
            </span>
          ),
        },
      ]}
      dataSource={rows}
    />
  )
}

function NvmeAttributes({ nvme }: { nvme: any }) {
  const rows: { key: string; name: string; unit?: string; abnormal?: boolean }[] = [
    {
      key: 'critical_warning',
      name: $gettext('Critical Warning'),
      abnormal: nvme.critical_warning > 0,
    },
    { key: 'temperature', name: $gettext('Temperature'), unit: ' °C' },
    {
      key: 'available_spare',
      name: $gettext('Available Spare'),
      unit: '%',
      abnormal: nvme.available_spare < nvme.available_spare_threshold,
    },
    { key: 'available_spare_threshold', name: $gettext('Available Spare Threshold'), unit: '%' },
    {
      key: 'percentage_used',
      name: $gettext('Percentage Used'),
      unit: '%',
      abnormal: nvme.percentage_used >= 100,
    },
    { key: 'data_units_read', name: $gettext('Data Units Read') },
    { key: 'data_units_written', name: $gettext('Data Units Written') },
    { key: 'host_reads', name: $gettext('Host Read Commands') },
    { key: 'host_writes', name: $gettext('Host Write Commands') },
    { key: 'controller_busy_time', name: $gettext('Controller Busy Time') },
    { key: 'power_cycles', name: $gettext('Power Cycles') },
    { key: 'power_on_hours', name: $gettext('Power On Hours') },
    { key: 'unsafe_shutdowns', name: $gettext('Unsafe Shutdowns') },
    { key: 'media_errors', name: $gettext('Media Errors'), abnormal: nvme.media_errors > 0 },
    { key: 'num_err_log_entries', name: $gettext('Error Log Entries') },
  ]

  return (
    <InfoList
      items={rows.map(({ key, name, unit = '', abnormal }) => [
        name,
        nvme[key] != null && (
          <span
            className={abnormal ? 'text-error' : undefined}
          >{`${nvme[key].toLocaleString()}${unit}`}</span>
        ),
      ])}
    />
  )
}
