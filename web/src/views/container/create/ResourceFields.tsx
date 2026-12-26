import { Form, InputNumber, Select } from 'antd'

import DynamicInput from '@/components/common/DynamicInput'
import FormGrid from '@/components/system/FormGrid'
import { $gettext } from '@/utils/gettext'
import { toOptions } from '@/utils/options'

import type { Ulimit } from './model'
import { required } from './rules'

const ulimitNames = [
  'core',
  'cpu',
  'data',
  'fsize',
  'locks',
  'memlock',
  'msgqueue',
  'nice',
  'nofile',
  'nproc',
  'rss',
  'rtprio',
  'rttime',
  'sigpending',
  'stack',
]

export default function ResourceFields() {
  return (
    <>
      <FormGrid columns={2}>
        <Form.Item
          name="memory"
          label={$gettext('Memory (MB)')}
          extra={$gettext('Maximum memory the container can use, in MB. 0 means no limit.')}
        >
          <InputNumber className="w-full" min={0} placeholder={$gettext('0 = no limit')} />
        </Form.Item>
        <Form.Item
          name="cpus"
          label={$gettext('CPU Cores')}
          extra={[
            $gettext(
              'Number of CPU cores the container can use. 0.5 means half a core, 2 means 2 cores.',
            ),
            $gettext('0 = no limit'),
          ].join(' ')}
        >
          <InputNumber
            className="w-full"
            min={0}
            precision={2}
            step={0.5}
            placeholder={$gettext('0 = no limit')}
          />
        </Form.Item>
        <Form.Item
          name="cpu_shares"
          label={$gettext('CPU Shares')}
          extra={$gettext(
            'Relative CPU weight. Default is 1024. Higher values get more CPU time when competing.',
          )}
        >
          <InputNumber className="w-full" min={0} max={262144} />
        </Form.Item>
        <Form.Item
          name="shm_size"
          label={$gettext('Shm Size (MB)')}
          extra={$gettext('Size of /dev/shm in MB. 0 means the Docker default (64 MB).')}
        >
          <InputNumber className="w-full" min={0} />
        </Form.Item>
      </FormGrid>
      <Form.Item
        name="ulimits"
        label={$gettext('Ulimits')}
        extra={$gettext(
          'Soft and hard limits for processes in the container, such as the number of open files (nofile). -1 means unlimited.',
        )}
      >
        <DynamicInput<Ulimit> onCreate={() => ({ name: 'nofile', soft: 65535, hard: 65535 })}>
          {(_, __, index) => (
            <div className="flex items-start gap-2 max-md:flex-wrap max-md:pb-2">
              <Form.Item
                name={['ulimits', index, 'name']}
                className="mb-0 max-md:basis-full md:w-40"
              >
                <Select options={toOptions(ulimitNames)} />
              </Form.Item>
              <Form.Item
                name={['ulimits', index, 'soft']}
                className="mb-0 min-w-0 flex-1"
                rules={[required()]}
              >
                <InputNumber
                  className="w-full"
                  min={-1}
                  controls={false}
                  placeholder={$gettext('Soft Limit')}
                />
              </Form.Item>
              <Form.Item
                name={['ulimits', index, 'hard']}
                className="mb-0 min-w-0 flex-1"
                rules={[required()]}
              >
                <InputNumber
                  className="w-full"
                  min={-1}
                  controls={false}
                  placeholder={$gettext('Hard Limit')}
                />
              </Form.Item>
            </div>
          )}
        </DynamicInput>
      </Form.Item>
    </>
  )
}
