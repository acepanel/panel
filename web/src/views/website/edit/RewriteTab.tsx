import { useQuery } from '@tanstack/react-query'
import { Flex, Form, Select, Typography } from 'antd'

import website from '@/api/panel/website'
import CommonEditor from '@/components/common/CommonEditor'
import FormGrid from '@/components/system/FormGrid'
import LoadError from '@/components/system/LoadError'
import { confirmAction } from '@/utils/confirm'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { toOptions } from '@/utils/options'

import type { TabProps } from './setting'

interface Props extends TabProps {
  preset?: string
  onPresetChange: (preset?: string) => void
}

export default function RewriteTab({ setting, patch, features, preset, onPresetChange }: Props) {
  const {
    data: rewrites,
    error,
    refetch,
  } = useQuery<Record<string, string>>({
    queryKey: ['website', 'rewrites'],
    queryFn: () => muteAlert(() => website.rewrites()),
  })
  const presets = Object.keys(rewrites ?? {})
  const content = setting.rewrite.trim()

  // 部分预设内容相同，没有选过时全部列出
  const matched = content ? presets.filter((name) => rewrites![name]!.trim() === content) : []
  const current = preset && matched.includes(preset) ? preset : matched.join(' / ')

  const handlePreset = async (name?: string) => {
    if (
      content &&
      matched.length === 0 &&
      !(await confirmAction({
        title: $gettext('Overwrite'),
        content: $gettext('The current rewrite rules will be replaced by the preset. Continue?'),
        okText: $gettext('Overwrite'),
      }))
    ) {
      return
    }
    onPresetChange(name)
    patch({ rewrite: name ? rewrites![name] : '' })
  }

  return (
    <Flex vertical className="h-full min-h-100">
      {error && (
        <div className="mb-6">
          <LoadError error={error} onRetry={refetch} />
        </div>
      )}
      {!error && (!rewrites || presets.length > 0) && (
        <FormGrid columns={2}>
          <Form.Item label={$gettext('Presets')}>
            <Select
              allowClear
              showSearch
              loading={!rewrites}
              value={current || null}
              options={toOptions(presets)}
              onChange={(name?: string) => void handlePreset(name)}
            />
          </Form.Item>
        </FormGrid>
      )}
      {features.htaccess && (
        <Typography.Text type="secondary" className="mb-2">
          {$gettext(
            'Rewrite rules are stored in the .htaccess file of the running directory, which the application itself may also modify',
          )}
        </Typography.Text>
      )}
      <div className="min-h-0 flex-1">
        <CommonEditor
          height="100%"
          lang={features.lang}
          value={setting.rewrite}
          onChange={(rewrite) => patch({ rewrite })}
        />
      </div>
    </Flex>
  )
}
