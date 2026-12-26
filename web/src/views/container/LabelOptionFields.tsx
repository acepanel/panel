import { Collapse, Form } from 'antd'

import PairInput from '@/components/common/PairInput'
import { $gettext } from '@/utils/gettext'

/** 网络与卷的标签和驱动选项，收在高级设置里 */
export default function LabelOptionFields() {
  return (
    <Collapse
      items={[
        {
          key: 'advanced',
          label: $gettext('Advanced Settings'),
          children: (
            <>
              <Form.Item name="labels" label={$gettext('Labels')}>
                <PairInput
                  keyPlaceholder={$gettext('Label name')}
                  valuePlaceholder={$gettext('Label value')}
                />
              </Form.Item>
              <Form.Item name="options" label={$gettext('Options')} className="mb-0">
                <PairInput
                  keyPlaceholder={$gettext('Option Name')}
                  valuePlaceholder={$gettext('Option Value')}
                />
              </Form.Item>
            </>
          ),
        },
      ]}
    />
  )
}
