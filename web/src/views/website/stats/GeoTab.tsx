import { useQuery } from '@tanstack/react-query'
import { Card, Segmented, Skeleton, theme } from 'antd'
import { MapChart } from 'echarts/charts'
import { GeoComponent, VisualMapComponent } from 'echarts/components'
import { registerMap, use as register, type EChartsCoreOption } from 'echarts/core'
import { useState } from 'react'

import website from '@/api/panel/website'
import type { DataTableColumn } from '@/components/system/DataTable'
import { SubTabsExtra } from '@/components/system/SubTabs'
import { usePx } from '@/design/scale'
import { useResponsive } from '@/hooks/useResponsive'
import { codeToGeoName, countryName } from '@/utils/country'
import { formatBytes } from '@/utils/file'
import { $gettext } from '@/utils/gettext'

import ChartCard from './ChartCard'
import { numberColumn } from './numberColumn'
import RankBarChart from './RankBarChart'
import RankView from './RankView'
import { useStatQuery } from './useStatQuery'

register([GeoComponent, MapChart, VisualMapComponent])

const loadMap = async () => {
  const response = await fetch('/data/world.json')
  registerMap('world', await response.json())
  return true
}

type GroupBy = 'country' | 'region'

export default function GeoTab() {
  const { isMobile } = useResponsive()
  const [groupBy, setGroupBy] = useState<GroupBy>('country')

  return (
    <>
      <SubTabsExtra>
        <Segmented<GroupBy>
          block={isMobile}
          value={groupBy}
          onChange={setGroupBy}
          options={[
            { label: $gettext('Country'), value: 'country' },
            { label: $gettext('Region'), value: 'region' },
          ]}
        />
      </SubTabsExtra>
      {/* 两种分组的数据不能混用，切换时重新挂载 */}
      <GeoRank key={groupBy} groupBy={groupBy} />
    </>
  )
}

function GeoRank({ groupBy }: { groupBy: GroupBy }) {
  const { loading, data, items, error, refresh } = useStatQuery({
    queryKey: ['statGeos', groupBy],
    queryFn: ({ start, end, sites }) => website.statGeos(start, end, sites, groupBy),
  })

  const byRegion = groupBy === 'region'
  const map = useQuery({
    queryKey: ['world-map'],
    queryFn: loadMap,
    enabled: !byRegion,
    staleTime: Infinity,
    gcTime: Infinity,
  })

  const title = byRegion ? $gettext('Region Distribution') : $gettext('Country Distribution')
  const nameOf = (row: any) =>
    (byRegion ? row.region : countryName(row.country)) || $gettext('Unknown')

  const renderChart = () => {
    // 地图加载失败时退回排行图
    if (byRegion || map.isError) {
      return (
        <RankBarChart
          title={title}
          items={items.slice(0, 15).map((row) => ({
            name: nameOf(row),
            requests: row.requests,
            extra: `${$gettext('Bandwidth')}: ${formatBytes(row.bandwidth)}`,
          }))}
        />
      )
    }
    if (map.isSuccess) return <WorldMap title={title} items={items} />
    return (
      <Card title={title}>
        <Skeleton active />
      </Card>
    )
  }

  const columns: DataTableColumn<any>[] = [
    {
      title: byRegion ? $gettext('Region') : $gettext('Country'),
      key: groupBy,
      minWidth: 100,
      ellipsis: true,
      render: (_, row) => nameOf(row),
    },
    numberColumn({ title: $gettext('Requests'), key: 'requests', width: 110 }),
    numberColumn({
      title: $gettext('Bandwidth'),
      key: 'bandwidth',
      width: 110,
      format: formatBytes,
    }),
  ]

  return (
    <RankView
      rowKey={groupBy}
      error={error}
      onRetry={refresh}
      loading={loading}
      columns={columns}
      dataSource={items}
      loaded={!!data}
      charts={items.length > 0 && renderChart()}
    />
  )
}

function WorldMap({ title, items }: { title: string; items: any[] }) {
  const { token } = theme.useToken()
  const px = usePx()

  // 多个国家代码可能对应同一地图区域，需合并
  const areas = new Map<string, any>()
  for (const { country, requests, bandwidth } of items) {
    // 地图里有未命名的区域，空名称会匹配上
    if (!country) continue
    const name = codeToGeoName[country] || country
    const area = areas.get(name)
    areas.set(name, {
      name,
      displayName: area?.displayName ?? countryName(country),
      value: (area?.value ?? 0) + requests,
      bandwidth: (area?.bandwidth ?? 0) + bandwidth,
    })
  }
  const data = [...areas.values()]

  const option: EChartsCoreOption = {
    tooltip: {
      trigger: 'item',
      formatter: ({ name, data }: any) => {
        if (!data?.value) return `${name}: ${$gettext('No data')}`
        return [
          data.displayName || name,
          `${$gettext('Requests')}: ${data.value.toLocaleString()}`,
          `${$gettext('Bandwidth')}: ${formatBytes(data.bandwidth)}`,
        ].join('<br/>')
      },
    },
    visualMap: {
      min: 0,
      max: Math.max(0, ...data.map(({ value }) => value)) || 100,
      orient: 'horizontal',
      left: 'center',
      bottom: 0,
      itemWidth: px(12),
      itemHeight: px(100),
      calculable: true,
      inRange: { color: [token.colorPrimaryBgHover, token.colorPrimary] },
      formatter: (value: number) => Math.round(value).toLocaleString(),
      textStyle: { color: token.colorTextSecondary },
    },
    series: [
      {
        type: 'map',
        map: 'world',
        left: 0,
        right: 0,
        top: 0,
        // 避开底部的图例
        bottom: px(44),
        preserveAspect: true,
        roam: true,
        emphasis: {
          label: { show: false },
          itemStyle: { areaColor: token.colorPrimaryHover },
        },
        select: { disabled: true },
        itemStyle: { areaColor: token.colorFillSecondary, borderColor: token.colorBgContainer },
        data,
      },
    ],
  }

  // 地图保持宽高比，高度按卡片宽度折算才能占满，上限与左侧的表一致
  return <ChartCard title={title} minHeight="clamp(15rem, 32vw, 60vh)" option={option} />
}
