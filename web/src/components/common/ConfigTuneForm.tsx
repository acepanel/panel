import { useQuery, type QueryKey } from '@tanstack/react-query'
import { Alert, Button, Flex, Form, Typography } from 'antd'
import { Fragment, useState } from 'react'

import DirtyLabel from '@/components/system/DirtyLabel'
import FormActions from '@/components/system/FormActions'
import FormSection from '@/components/system/FormSection'
import LoadState from '@/components/system/LoadState'
import SubTabs from '@/components/system/SubTabs'
import { useDraftForm } from '@/hooks/useDraftForm'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'
import {
  decodeNumber,
  decodeSize,
  encodeNumber,
  encodeSize,
  type TuneField,
  type TuneGroup,
  type TunePreset,
} from '@/utils/tune'
import type { TuneProfile } from '@/utils/tunepreset'

import TuneControl from './TuneControl'
import TuneItem from './TuneItem'
import TunePresetModal from './TunePresetModal'

interface ConfigTuneFormProps {
  /** 同时用于保存未提交的修改 */
  queryKey: QueryKey
  /** 须同步发起请求，失败时代替表单显示原因 */
  fetch: () => Promise<Record<string, any>>
  /** 提交全部字段 */
  save: (values: Record<string, any>) => Promise<unknown>
  /** 传入改过的字段，返回 true 表示已自行提示成功 */
  onSaved?: (changedKeys: string[]) => unknown
  groups: TuneGroup[]
  /** 打开时选中的分组，缺省为第一组 */
  defaultGroup?: string
  preset?: TunePreset
  /** 保存后会重启服务 */
  restart?: boolean
}

// 控件表示不了的 number / size 值保留原文字符串
const decode = (field: TuneField, val: any) => {
  switch (field.type) {
    case 'number':
      return decodeNumber(val, field.min, field.max)
    case 'size':
      return decodeSize(val, field.defaultUnit ?? '', field.min, field.max)
    case 'select':
      return val || null
    case 'switch':
      return Boolean(val)
    default:
      return val ?? ''
  }
}

// 空串表示注释掉该配置项
const encode = (field: TuneField, val: any) => {
  switch (field.type) {
    case 'number':
      return encodeNumber(val)
    case 'size':
      return encodeSize(val)
    case 'select':
      return val ?? ''
    default:
      return val
  }
}

const decodeFields = (fields: TuneField[], data: Record<string, any>) =>
  Object.fromEntries(fields.map((field) => [field.key, decode(field, data[field.key])]))

export default function ConfigTuneForm({ fetch, ...props }: ConfigTuneFormProps) {
  const { data, error, refetch } = useQuery({
    queryKey: props.queryKey,
    queryFn: () => muteAlert(() => fetch()),
  })
  if (data) return <TuneForm initial={data} {...props} />
  return <LoadState error={error} onRetry={refetch} />
}

/** 用于提示的原值，密码不显示 */
const describe = (field: TuneField, val: any) => {
  if (field.password) return '******'
  if (field.type === 'switch') return val ? $gettext('Enabled') : $gettext('Disabled')
  const raw = String(encode(field, val))
  return field.options?.find(({ value }) => value === raw)?.label || raw
}

interface TuneFormProps extends Omit<ConfigTuneFormProps, 'fetch'> {
  initial: Record<string, any>
}

function TuneForm({
  queryKey,
  initial,
  save,
  onSaved,
  groups,
  defaultGroup = groups[0]!.name,
  preset,
  restart,
}: TuneFormProps) {
  const [activeGroup, setActiveGroup] = useState(defaultGroup)
  const [presetOpen, setPresetOpen] = useState(false)
  const fields = groups.flatMap((group) => group.fields)
  const { formProps, original, changed, getPayload, sync, reset } = useDraftForm<
    Record<string, any>
  >({
    queryKey,
    saved: initial,
    decode: (data) => decodeFields(fields, data),
    encode: (values) =>
      Object.fromEntries(fields.map((field) => [field.key, encode(field, values[field.key])])),
  })

  const handleSave = async () => {
    const payload = getPayload()
    await save(payload)
    const next = { ...initial, ...payload }
    queryClient.setQueryData(queryKey, next)
    sync(next)
    void queryClient.invalidateQueries({ queryKey: ['systemctl', 'status'] })
    if ((await onSaved?.(changed)) !== true) message.success($gettext('Saved successfully'))
  }

  const handlePreset = (profile: TuneProfile) => {
    const values = preset!.apply(profile)
    formProps.form.setFieldsValue(
      decodeFields(
        fields.filter((field) => field.key in values),
        values,
      ),
    )
    const keys = sync()
    const first = groups.find((group) => group.fields.some(({ key }) => keys.includes(key)))
    if (first) setActiveGroup(first.name)
    message.success($gettext('Generated, review the values and save'))
  }

  const presetButton = preset && (
    <Button onClick={() => setPresetOpen(true)}>
      {$gettext('Generate Recommended Configuration')}
    </Button>
  )

  const renderGroup = ({ tip, tipType, fields }: TuneGroup) => {
    const warning = tip && tipType === 'warning'
    return (
      <Flex vertical gap="medium">
        {warning && <Alert showIcon type="warning" title={tip} />}
        <FormSection description={!warning && tip}>
          {fields.map((field) => {
            const { key, label, heading, ...control } = field
            return (
              <Fragment key={key}>
                {heading && (
                  <Typography.Title level={5} className="col-span-full">
                    {heading}
                  </Typography.Title>
                )}
                <TuneItem
                  name={key}
                  label={label}
                  original={changed.includes(key) ? describe(field, original[key]) : undefined}
                >
                  <TuneControl {...control} />
                </TuneItem>
              </Fragment>
            )
          })}
        </FormSection>
      </Flex>
    )
  }

  return (
    <>
      <Form {...formProps}>
        {groups.length > 1 ? (
          <SubTabs
            activeKey={activeGroup}
            onChange={setActiveGroup}
            extra={presetButton}
            items={groups.map((group) => ({
              key: group.name,
              label: (
                <DirtyLabel dirty={group.fields.some(({ key }) => changed.includes(key))}>
                  {group.tab}
                </DirtyLabel>
              ),
              children: renderGroup(group),
            }))}
          />
        ) : (
          <Flex vertical gap="medium">
            {presetButton && <Flex justify="end">{presetButton}</Flex>}
            {renderGroup(groups[0]!)}
          </Flex>
        )}
        <FormActions
          dirty={changed.length > 0}
          count={changed.length}
          restart={restart}
          onReset={reset}
          onSave={handleSave}
        />
      </Form>
      {preset && (
        <TunePresetModal
          open={presetOpen}
          onOpenChange={setPresetOpen}
          fields={preset.fields}
          scenarioOptions={preset.scenarioOptions}
          memoryRatio={preset.memoryRatio}
          onGenerate={handlePreset}
        />
      )}
    </>
  )
}
