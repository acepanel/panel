import { useQuery } from '@tanstack/react-query'
import { Empty } from 'antd'

import php from '@/api/panel/environment/php'
import AppButton from '@/components/system/AppButton'
import FormSection from '@/components/system/FormSection'
import LoadState from '@/components/system/LoadState'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'
import { notifyTaskSubmitted } from '@/utils/task'

import MirrorField from '../MirrorField'

/** 官方源留空 */
const composerMirrors = () => [
  { label: $gettext('Official'), value: '' },
  { label: $gettext('Aliyun Mirror'), value: 'https://mirrors.aliyun.com/composer/' },
  { label: $gettext('Tencent Mirror'), value: 'https://mirrors.tencent.com/composer/' },
]

export default function ComposerTab({ slug }: { slug: number }) {
  const queryKey = ['php', 'composer', slug]
  const { data, error, refetch } = useQuery({
    queryKey,
    queryFn: () => muteAlert(() => php.composer(slug)),
  })

  const handleInstall = async () => {
    await php.installComposer(slug)
    notifyTaskSubmitted()
  }

  const handleSaveMirror = async (mirror: string) => {
    await php.setComposerMirror(slug, mirror)
    queryClient.setQueryData(queryKey, { ...data, mirror })
  }

  if (!data) return <LoadState error={error} onRetry={refetch} />

  if (!data.installed) {
    return (
      <Empty description={$gettext('Composer is not installed.')}>
        <AppButton type="primary" onClick={handleInstall}>
          {$gettext('Install')}
        </AppButton>
      </Empty>
    )
  }

  return (
    <FormSection
      title={`${$gettext('Composer')} ${data.version}`}
      extra={<AppButton onClick={handleInstall}>{$gettext('Update')}</AppButton>}
    >
      <MirrorField
        value={data.mirror}
        save={handleSaveMirror}
        tip={$gettext(
          'The mirror is a global setting shared by all PHP versions. Use a mirror to speed up package downloads in mainland China.',
        )}
        placeholder={$gettext('Official')}
        options={composerMirrors()}
      />
    </FormSection>
  )
}
