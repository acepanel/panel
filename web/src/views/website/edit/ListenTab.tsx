import { Checkbox, Form, Input } from 'antd'

import DynamicInput from '@/components/common/DynamicInput'
import ListInput from '@/components/common/ListInput'
import { $gettext } from '@/utils/gettext'

import { toggleArg, type Listen, type TabProps } from './setting'

export default function ListenTab({ setting, patch, features }: TabProps) {
  return (
    <>
      <Form.Item label={$gettext('Domain')}>
        <ListInput
          min={1}
          placeholder="example.com"
          value={setting.domains}
          onChange={(domains) => patch({ domains })}
        />
      </Form.Item>
      <Form.Item className="mb-0" label={$gettext('Listening Address')}>
        <DynamicInput<Listen>
          value={setting.listens}
          onChange={(listens) => patch({ listens })}
          onCreate={() => ({ address: '', args: [] })}
        >
          {(listen, update) => (
            // 手机上勾选项另起一行，组间加大间距以区分归属
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 max-md:pb-2">
              <Input
                allowClear
                className="min-w-40 flex-1"
                value={listen.address}
                onChange={(e) => update({ ...listen, address: e.target.value })}
              />
              <Checkbox
                checked={listen.args.includes('ssl')}
                onChange={(e) => update(toggleArg(listen, 'ssl', e.target.checked))}
              >
                HTTPS
              </Checkbox>
              {features.quic && (
                <Checkbox
                  checked={listen.args.includes('quic')}
                  onChange={(e) => update(toggleArg(listen, 'quic', e.target.checked))}
                >
                  QUIC(HTTP3)
                </Checkbox>
              )}
            </div>
          )}
        </DynamicInput>
      </Form.Item>
    </>
  )
}
