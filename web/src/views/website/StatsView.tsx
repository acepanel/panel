import { useIsFetching } from '@tanstack/react-query'
import { Grid, Select } from 'antd'
import dayjs from 'dayjs'
import { useState } from 'react'

import TimeRangePicker from '@/components/common/TimeRangePicker'
import RefreshButton from '@/components/system/RefreshButton'
import SubTabs from '@/components/system/SubTabs'
import TableToolbar from '@/components/system/TableToolbar'
import { formatDateTime } from '@/utils/common'
import { $gettext } from '@/utils/gettext'

import ClientsTab from './stats/ClientsTab'
import ErrorsTab from './stats/ErrorsTab'
import GeoTab from './stats/GeoTab'
import IPsTab from './stats/IPsTab'
import OverviewTab from './stats/OverviewTab'
import SitesTab from './stats/SitesTab'
import SlowURIsTab from './stats/SlowURIsTab'
import SpidersTab from './stats/SpidersTab'
import { StatContext, type TimePreset } from './stats/statContext'
import StatusCodesTab from './stats/StatusCodesTab'
import URIsTab from './stats/URIsTab'

type Range = [number, number]

const daysAgo = (days: number) => dayjs().subtract(days, 'day').startOf('day').valueOf()

const rangeOf = (preset: TimePreset, custom: Range): Range => {
  switch (preset) {
    case 'today':
      return [daysAgo(0), daysAgo(0)]
    case 'yesterday':
      return [daysAgo(1), daysAgo(1)]
    case '7d':
      return [daysAgo(6), daysAgo(0)]
    case '30d':
      return [daysAgo(29), daysAgo(0)]
    default:
      return custom
  }
}

const tabItems = () => [
  { key: 'overview', label: $gettext('Overview'), children: <OverviewTab /> },
  { key: 'sites', label: $gettext('Sites'), children: <SitesTab /> },
  { key: 'spiders', label: $gettext('Spiders'), children: <SpidersTab /> },
  { key: 'clients', label: $gettext('Clients'), children: <ClientsTab /> },
  { key: 'ips', label: $gettext('IPs'), children: <IPsTab /> },
  { key: 'geos', label: $gettext('Geo'), children: <GeoTab /> },
  { key: 'uris', label: $gettext('URIs'), children: <URIsTab /> },
  { key: 'status_codes', label: $gettext('Status Codes'), children: <StatusCodesTab /> },
  { key: 'slow_uris', label: $gettext('Slow Requests'), children: <SlowURIsTab /> },
  { key: 'errors', label: $gettext('Errors'), children: <ErrorsTab /> },
]

const toDate = (time: number) => formatDateTime(time, 'YYYY-MM-DD')

export default function StatsView() {
  const [tab, setTab] = useState('overview')
  const [activePreset, setActivePreset] = useState<TimePreset>('today')
  const [customRange, setCustomRange] = useState<Range>([0, 0])
  const [selectedSites, setSelectedSites] = useState<string[]>([])
  const [siteOptions, setSiteOptions] = useState<{ label: string; value: string }[]>([])
  const [errorStatus, setErrorStatus] = useState(0)
  const [refreshKey, setRefreshKey] = useState(0)
  // 实时流量一直在轮询，不计入
  const fetching = useIsFetching({
    queryKey: ['website'],
    predicate: ({ queryKey }) => queryKey[1] !== 'statRealtime',
  })

  // 更窄时标签行放不下全部筛选，各标签统一另起一行，切换时内容不跳动
  const { xxxl } = Grid.useBreakpoint()

  const range = rangeOf(activePreset, customRange)

  const filters = (
    <>
      <Select
        mode="multiple"
        allowClear
        popupMatchSelectWidth={false}
        maxTagCount="responsive"
        maxTagTextLength={12}
        maxTagPlaceholder={(omitted) => `+${omitted.length}`}
        className="w-40"
        placeholder={$gettext('All Sites')}
        options={siteOptions}
        value={selectedSites}
        onChange={setSelectedSites}
      />
      <TimeRangePicker
        presets={[
          { label: $gettext('Today'), value: 'today' },
          { label: $gettext('Yesterday'), value: 'yesterday' },
          { label: $gettext('Last 7 Days'), value: '7d' },
          { label: $gettext('Last 30 Days'), value: '30d' },
        ]}
        value={activePreset}
        range={range}
        onChange={(preset, custom) => {
          setActivePreset(preset)
          if (custom) setCustomRange(custom)
        }}
      />
      <RefreshButton loading={fetching > 0} onClick={() => setRefreshKey((key) => key + 1)} />
    </>
  )

  return (
    <StatContext
      value={{
        dateRange: { start: toDate(range[0]), end: toDate(range[1]) },
        isToday: range[0] >= daysAgo(0),
        sites: selectedSites.join(','),
        activePreset,
        refreshKey,
        setSiteOptions,
        errorStatus,
        setErrorStatus,
        openErrors: ({ site, status = 0 } = {}) => {
          if (site) setSelectedSites([site])
          setErrorStatus(status)
          setTab('errors')
        },
      }}
    >
      <SubTabs
        activeKey={tab}
        onChange={setTab}
        items={tabItems().map(({ children, ...item }) => ({
          ...item,
          children: (
            <>
              {!xxxl && <TableToolbar extra={filters} />}
              {children}
            </>
          ),
        }))}
        extra={xxxl && filters}
      />
    </StatContext>
  )
}
