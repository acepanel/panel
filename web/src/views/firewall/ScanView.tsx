import { useIsFetching } from '@tanstack/react-query'
import dayjs from 'dayjs'
import { useState } from 'react'

import TimeRangePicker from '@/components/common/TimeRangePicker'
import RefreshButton from '@/components/system/RefreshButton'
import SubTabs from '@/components/system/SubTabs'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import BlocksPane from './scan/BlocksPane'
import EventsPane from './scan/EventsPane'
import OverviewPane from './scan/OverviewPane'
import SettingPane, { DisabledAlert } from './scan/SettingPane'
import { emptyFilters, formatDate, type OnFilter } from './scan/shared'

type Preset = 'today' | '7d' | '30d'

interface Period {
  preset: Preset | 'custom'
  custom?: [number, number]
}

const presetDays: Record<Preset, number> = { today: 1, '7d': 7, '30d': 30 }

const rangeOf = ({ preset, custom }: Period): [number, number] =>
  preset === 'custom'
    ? custom!
    : [
        dayjs()
          .subtract(presetDays[preset] - 1, 'day')
          .startOf('day')
          .valueOf(),
        dayjs().endOf('day').valueOf(),
      ]

export default function ScanView() {
  const [currentTab, setCurrentTab] = useState('overview')
  const [period, setPeriod] = useState<Period>({ preset: '7d' })
  const [filters, setFilters] = useState(emptyFilters)
  const fetching = useIsFetching({ queryKey: ['firewall'] })

  const range = rangeOf(period)
  const dates = { start: formatDate(range[0]), end: formatDate(range[1]) }

  const openEvents: OnFilter = (patch) => {
    setFilters({ ...emptyFilters, ...patch })
    setCurrentTab('events')
  }

  return (
    <SubTabs
      activeKey={currentTab}
      onChange={setCurrentTab}
      extra={
        currentTab !== 'setting' && (
          <>
            {currentTab !== 'blocks' && (
              <TimeRangePicker
                presets={[
                  { label: $gettext('Today'), value: 'today' },
                  { label: $gettext('Last 7 Days'), value: '7d' },
                  { label: $gettext('Last 30 Days'), value: '30d' },
                ]}
                value={period.preset}
                range={range}
                onChange={(preset, custom) => setPeriod({ preset, custom })}
              />
            )}
            <RefreshButton
              loading={fetching > 0}
              onClick={() => queryClient.invalidateQueries({ queryKey: ['firewall'] })}
            />
          </>
        )
      }
      items={[
        {
          key: 'overview',
          label: $gettext('Overview'),
          children: (
            <>
              <DisabledAlert />
              <OverviewPane {...dates} onFilter={openEvents} />
            </>
          ),
        },
        {
          key: 'events',
          label: $gettext('Scan Events'),
          children: (
            <>
              <DisabledAlert />
              <EventsPane {...dates} filters={filters} onFiltersChange={setFilters} />
            </>
          ),
        },
        {
          key: 'blocks',
          label: $gettext('Blocked IPs'),
          children: (
            <>
              <DisabledAlert />
              <BlocksPane />
            </>
          ),
        },
        { key: 'setting', label: $gettext('Settings'), children: <SettingPane /> },
      ]}
    />
  )
}
