import { ExportOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { Avatar, Button, Card, Empty, Flex, Pagination, Spin, Tag, Typography } from 'antd'
import { useState } from 'react'

import app from '@/api/panel/app'
import template from '@/api/panel/template'
import LoadError from '@/components/system/LoadError'
import { usePagedTable } from '@/hooks/usePagedTable'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

import StoreToolbar from './StoreToolbar'
import TemplateDeployModal from './TemplateDeployModal'
import type { Category, Template } from './types'

const pageSizes = [12, 24, 48, 96]

const gridClass = 'grid grid-cols-[repeat(auto-fill,minmax(14.375rem,1fr))] gap-4'

export default function TemplateView() {
  const [category, setCategory] = useState('')
  const [keyword, setKeyword] = useState('')
  const [deployOpen, setDeployOpen] = useState(false)
  const [selected, setSelected] = useState<Template | null>(null)

  const categories = useQuery<Category[] | null>({
    queryKey: ['app', 'categories'],
    queryFn: () => muteAlert(() => app.categories()),
  })
  const { data, items, total, loading, error, pagination, refresh } = usePagedTable<Template>({
    queryKey: ['template', 'list', category, keyword],
    queryFn: (page, pageSize) =>
      muteAlert(() => template.list(page, pageSize, category || undefined, keyword || undefined)),
    defaultPageSize: pageSizes[0],
    pageSizes,
  })

  const categoryLabel = (value: string) =>
    categories.data?.find((item) => item.value === value)?.label ?? value

  const loadError = categories.error ?? error
  const handleRefresh = () => Promise.all([categories.refetch(), refresh()])

  const handleDeploy = (item: Template) => {
    setSelected(item)
    setDeployOpen(true)
  }

  const renderTemplates = () => {
    if (loadError) return <LoadError error={loadError} onRetry={handleRefresh} />
    if (!data) {
      return (
        <div className={gridClass}>
          {Array.from({ length: 8 }, (_, index) => (
            <Card key={index} loading />
          ))}
        </div>
      )
    }
    return (
      <>
        {/* 已有数据时短请求不闪遮罩 */}
        <Spin spinning={loading} delay={300}>
          {items.length > 0 ? (
            <div className={gridClass}>
              {items.map((item) => (
                <TemplateCard
                  key={item.slug}
                  template={item}
                  categoryLabel={categoryLabel}
                  onDeploy={() => handleDeploy(item)}
                />
              ))}
            </div>
          ) : (
            <Empty description={$gettext('No data')} />
          )}
        </Spin>
        {total > pageSizes[0]! && <Pagination {...pagination} align="end" className="mt-4" />}
      </>
    )
  }

  return (
    <>
      <StoreToolbar
        categories={categories.data}
        category={category}
        onCategoryChange={setCategory}
        onSearch={setKeyword}
        loading={loading}
        onRefresh={handleRefresh}
      />
      {renderTemplates()}
      <TemplateDeployModal open={deployOpen} onOpenChange={setDeployOpen} template={selected} />
    </>
  )
}

interface TemplateCardProps {
  template: Template
  categoryLabel: (value: string) => string
  onDeploy: () => void
}

function TemplateCard({ template, categoryLabel, onDeploy }: TemplateCardProps) {
  const { icon, name, description, website, local, categories } = template

  return (
    <Card classNames={{ body: 'flex h-full flex-col gap-2' }}>
      <Flex align="center" gap="small" className="min-h-6">
        {icon && <Avatar shape="square" size="small" src={icon} className="shrink-0" />}
        <Typography.Text strong ellipsis={{ tooltip: name }} className="flex-1">
          {name}
        </Typography.Text>
        {website && (
          <Button
            type="text"
            // 不撑高标题行，图标与部署按钮右对齐
            className="-my-1.5 -me-2"
            icon={<ExportOutlined />}
            title={$gettext('Website')}
            aria-label={$gettext('Website')}
            href={website}
            target="_blank"
            rel="noreferrer"
          />
        )}
      </Flex>
      <Typography.Paragraph
        type="secondary"
        className="mb-0 flex-1"
        ellipsis={{ rows: 2, tooltip: description }}
      >
        {description}
      </Typography.Paragraph>
      <Flex align="end" justify="space-between" gap="small">
        <Flex wrap align="center" className="min-h-8 gap-1">
          {local && <Tag>{$gettext('Local')}</Tag>}
          {categories?.map((value) => (
            <Tag key={value}>{categoryLabel(value)}</Tag>
          ))}
        </Flex>
        <Button onClick={onDeploy}>{$gettext('Deploy')}</Button>
      </Flex>
    </Card>
  )
}
