import { useQuery } from '@tanstack/react-query'
import { Button, Form } from 'antd'
import { useState } from 'react'

import php from '@/api/panel/environment/php'
import TunePresetModal from '@/components/common/TunePresetModal'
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
import { phpPreset, type TuneProfile } from '@/utils/tunepreset'

import { fromTune, toPayload } from './tune'
import { ChangedContext, getTuneGroups } from './tuneGroups'

interface TuneTabProps {
  slug: number
  /** 返回 true 表示已自行提示成功 */
  onSaved: () => unknown
}

export default function TuneTab({ slug, onSaved }: TuneTabProps) {
  const { data, error, refetch } = useQuery({
    queryKey: ['php', 'configTune', slug],
    queryFn: () => muteAlert(() => php.configTune(slug)),
  })
  if (!data) return <LoadState error={error} onRetry={refetch} />
  return <TuneForm slug={slug} initial={data} onSaved={onSaved} />
}

interface TuneFormProps extends TuneTabProps {
  initial: Record<string, any>
}

function TuneForm({ slug, initial, onSaved }: TuneFormProps) {
  const queryKey = ['php', 'configTune', slug]
  const [activeGroup, setActiveGroup] = useState('general')
  const [presetOpen, setPresetOpen] = useState(false)
  const { formProps, original, changed, getPayload, sync, reset } = useDraftForm({
    queryKey,
    saved: initial,
    decode: fromTune,
    encode: toPayload,
  })
  const { form } = formProps
  const groups = getTuneGroups(slug)
  const previous = Object.fromEntries(
    Object.entries(toPayload(original)).filter(([key]) => changed.includes(key)),
  )

  const handleValuesChange = (changedValues: Record<string, any>) => {
    // 换了处理器，原来的路径不再适用
    if ('session_save_handler' in changedValues) {
      form.setFieldsValue({ session_path_raw: false, session_save_path: '' })
    }
    sync()
  }

  const handleSave = async () => {
    const payload = getPayload()
    await php.saveConfigTune(slug, payload)
    const next = { ...initial, ...payload }
    queryClient.setQueryData(queryKey, next)
    sync(next)
    if (onSaved() !== true) message.success($gettext('Saved successfully'))
  }

  const handlePreset = (profile: TuneProfile) => {
    const preset = phpPreset(profile)
    form.setFieldsValue({
      pm: preset.pm,
      pm_max_children: preset.pmMaxChildren,
      pm_start_servers: preset.pmStartServers,
      pm_min_spare_servers: preset.pmMinSpareServers,
      pm_max_spare_servers: preset.pmMaxSpareServers,
      memory_limit: { num: preset.memoryLimitM, unit: 'M' },
      opcache_memory_consumption: preset.opcacheMemoryConsumption,
      opcache_interned_strings_buffer: preset.opcacheInternedStringsBuffer,
      opcache_max_accelerated_files: preset.opcacheMaxAcceleratedFiles,
      opcache_revalidate_freq: preset.opcacheRevalidateFreq,
      // JIT 从 PHP 8.0 开始才有
      ...(slug >= 80 && {
        opcache_jit: preset.opcacheJit,
        opcache_jit_buffer_size: { num: preset.opcacheJitBufferSizeM, unit: 'M' },
      }),
    })
    const keys = sync()
    const first = groups.find((group) => group.keys.some((key) => keys.includes(key)))
    if (first) setActiveGroup(first.key)
    message.success($gettext('Generated, review the values and save'))
  }

  return (
    <>
      <Form {...formProps} onValuesChange={handleValuesChange}>
        <ChangedContext value={previous}>
          <SubTabs
            activeKey={activeGroup}
            onChange={setActiveGroup}
            extra={
              <Button onClick={() => setPresetOpen(true)}>
                {$gettext('Generate Recommended Configuration')}
              </Button>
            }
            items={groups.map(({ key, label, keys, tip, fields }) => ({
              key,
              label: (
                <DirtyLabel dirty={keys.some((item) => changed.includes(item))}>{label}</DirtyLabel>
              ),
              children: <FormSection description={tip}>{fields}</FormSection>,
            }))}
          />
        </ChangedContext>
        <FormActions
          dirty={changed.length > 0}
          count={changed.length}
          onReset={reset}
          onSave={handleSave}
        />
      </Form>
      <TunePresetModal
        open={presetOpen}
        onOpenChange={setPresetOpen}
        fields={['memory']}
        scenarioOptions={[
          { label: $gettext('WordPress / general (~50MB per process)'), value: '50' },
          { label: $gettext('Framework application (~80MB per process)'), value: '80' },
          { label: $gettext('Heavy application (~128MB per process)'), value: '128' },
        ]}
        scenarioLabel={$gettext('Application Profile')}
        memoryRatio={0.5}
        onGenerate={handlePreset}
      />
    </>
  )
}
