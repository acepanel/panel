import prometheus from '@/api/apps/prometheus'
import ConfigTuneForm from '@/components/common/ConfigTuneForm'
import { $gettext } from '@/utils/gettext'
import type { TuneGroup } from '@/utils/tune'

export default function PrometheusConfigTuneView() {
  const groups: TuneGroup[] = [
    {
      name: 'general',
      tab: $gettext('General'),
      fields: [
        {
          key: 'scrape_interval',
          label: $gettext('Scrape Interval (scrape_interval)'),
          type: 'text',
          placeholder: $gettext('e.g. 15s'),
        },
        {
          key: 'evaluation_interval',
          label: $gettext('Evaluation Interval (evaluation_interval)'),
          type: 'text',
          placeholder: $gettext('e.g. 15s'),
        },
        {
          key: 'scrape_timeout',
          label: $gettext('Scrape Timeout (scrape_timeout)'),
          type: 'text',
          placeholder: $gettext('e.g. 10s'),
        },
      ],
    },
  ]

  return (
    <ConfigTuneForm
      queryKey={['prometheus', 'configTune']}
      fetch={prometheus.configTune}
      save={prometheus.saveConfigTune}
      groups={groups}
      restart
    />
  )
}
