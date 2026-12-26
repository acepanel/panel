import { Segmented } from 'antd'

import php from '@/api/panel/environment/php'
import ConfigEditorPane from '@/components/common/ConfigEditorPane'
import { $gettext } from '@/utils/gettext'

interface ConfigTabProps {
  slug: number
  /** main 或 fpm，由页面保存，切换标签后不变 */
  target: string
  onTargetChange: (target: string) => void
  onSaved: () => unknown
}

export default function ConfigTab({ slug, target, onTargetChange, onSaved }: ConfigTabProps) {
  const version = (slug / 10).toFixed(1)
  const file =
    target === 'main'
      ? {
          queryKey: ['php', 'config', slug],
          fetch: () => php.config(slug),
          save: (content: string) => php.saveConfig(slug, content),
          tip: $gettext(
            'This modifies the PHP %{ version } main configuration file. If you do not understand the meaning of each parameter, please do not modify it randomly!',
            { version },
          ),
        }
      : {
          queryKey: ['php', 'fpmConfig', slug],
          fetch: () => php.fpmConfig(slug),
          save: (content: string) => php.saveFPMConfig(slug, content),
          tip: $gettext(
            'This modifies the PHP %{ version } FPM configuration file. If you do not understand the meaning of each parameter, please do not modify it randomly!',
            { version },
          ),
        }

  return (
    <ConfigEditorPane {...file} onSaved={onSaved}>
      <Segmented
        options={[
          { label: $gettext('Main Configuration'), value: 'main' },
          { label: $gettext('FPM Configuration'), value: 'fpm' },
        ]}
        value={target}
        onChange={onTargetChange}
      />
    </ConfigEditorPane>
  )
}
