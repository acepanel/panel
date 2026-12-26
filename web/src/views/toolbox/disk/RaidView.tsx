import { useQuery } from '@tanstack/react-query'
import { Card, Empty, Flex, Progress, Tag } from 'antd'

import disk from '@/api/panel/toolbox-disk'
import DataTable from '@/components/system/DataTable'
import InfoList from '@/components/system/InfoList'
import LoadState from '@/components/system/LoadState'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

import NoteExtra from '../NoteExtra'

interface RaidDevice {
  name: string
  slot: string
  size: string
  state: string
  model: string
  serial: string
}

interface RaidArray {
  name: string
  raid_level: string
  size: string
  state: string
  strip_size: string
  active_devices: number
  total_devices: number
  rebuild_pct?: string
  devices: RaidDevice[] | null
}

interface RaidController {
  model: string
  serial: string
  firmware: string
  cache_size: string
}

interface RaidInfo {
  available: boolean
  message: string
  type: string
  controllers: RaidController[] | null
  arrays: RaidArray[] | null
}

const raidTypes: Record<string, string> = {
  mdadm: 'Linux Software RAID (mdadm)',
  megaraid: 'MegaRAID (LSI/Broadcom)',
  hpsa: 'HP Smart Array',
  adaptec: 'Adaptec',
}

// 按严重程度排列，dgrd、optl 等是 MegaRAID 的缩写
const stateColors: [color: string, pattern: RegExp][] = [
  ['red', /fail|fault|offline|error|offln|ofln/i],
  ['orange', /degrad|rebuild|recover|dgrd|pdgd|rbld/i],
  ['green', /clean|active|optimal|online|optl|onln|^ok$/i],
]

/** 可同时含多个状态，如 clean, degraded，按最严重的取色 */
function StateTag({ state }: { state: string }) {
  return (
    <Tag
      color={stateColors.find(([, pattern]) => pattern.test(state))?.[0]}
      className="font-normal"
    >
      {state || '-'}
    </Tag>
  )
}

export default function RaidView() {
  const { data, error, isFetching, refetch } = useQuery<RaidInfo>({
    queryKey: ['toolbox-disk', 'raidInfo'],
    queryFn: () => muteAlert(() => disk.raidInfo()),
  })

  return (
    <>
      <NoteExtra
        note={data?.available && `${$gettext('RAID Type')}: ${raidTypes[data.type] ?? data.type}`}
        loading={isFetching}
        onRefresh={refetch}
      />
      {error || !data ? <LoadState error={error} onRetry={refetch} /> : <RaidContent data={data} />}
    </>
  )
}

function RaidContent({ data }: { data: RaidInfo }) {
  if (!data.available) return <Empty description={data.message || $gettext('No RAID Detected')} />
  const { type, arrays, controllers } = data
  return (
    <Flex vertical gap="medium">
      {controllers?.map((controller, i) => (
        <Card key={i} title={`${$gettext('Controller')} #${i + 1}`}>
          <InfoList
            items={[
              [$gettext('Model'), controller.model],
              [$gettext('Serial Number'), controller.serial],
              [$gettext('Firmware'), controller.firmware],
              [$gettext('Cache Size'), controller.cache_size],
            ]}
          />
        </Card>
      ))}
      {arrays?.map((array, i) => (
        <ArrayCard key={i} type={type} array={array} />
      ))}
      {!arrays?.length && <Empty description={$gettext('No RAID arrays found')} />}
    </Flex>
  )
}

function ArrayCard({ type, array }: { type: string; array: RaidArray }) {
  const { devices, active_devices: active, total_devices: total, rebuild_pct: rebuild } = array

  return (
    <Card
      title={
        <Flex align="center" gap="small">
          {array.name}
          <StateTag state={array.state} />
        </Flex>
      }
    >
      <Flex vertical gap="medium">
        <InfoList
          items={[
            [$gettext('RAID Level'), array.raid_level],
            [$gettext('Size'), array.size],
            [$gettext('Strip Size'), array.strip_size],
            [$gettext('Devices'), active + total > 0 && `${active} / ${total}`],
            [
              $gettext('Rebuild Progress'),
              rebuild && (
                <Progress className="mt-1 max-w-80" status="normal" percent={parseFloat(rebuild)} />
              ),
            ],
          ]}
        />
        {!!devices?.length && (
          <DataTable<RaidDevice>
            rowKey={(row) => `${row.name}:${row.slot}`}
            columns={[
              {
                title: $gettext('Device'),
                key: 'name',
                minWidth: 160,
                // MegaRAID 只有插槽号
                render: (_, row) => row.name || '-',
              },
              {
                title: $gettext('Status'),
                key: 'state',
                width: 160,
                render: (_, row) => <StateTag state={row.state} />,
              },
              { title: $gettext('Slot'), key: 'slot', dataIndex: 'slot', width: 100 },
              {
                title: $gettext('Size'),
                key: 'size',
                width: 120,
                align: 'end',
                // mdadm 不输出成员盘的大小
                render: (_, row) => row.size || '-',
              },
              // mdadm 没有型号和序列号
              ...(type === 'mdadm'
                ? []
                : [
                    { title: $gettext('Model'), key: 'model', dataIndex: 'model', minWidth: 160 },
                    {
                      title: $gettext('Serial'),
                      key: 'serial',
                      dataIndex: 'serial',
                      minWidth: 160,
                    },
                  ]),
            ]}
            dataSource={devices}
          />
        )}
      </Flex>
    </Card>
  )
}
