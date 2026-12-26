import AppButton from '@/components/system/AppButton'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'

export default function CliButton({ setCli }: { setCli: () => Promise<unknown> }) {
  const handleClick = async () => {
    await setCli()
    message.success($gettext('Set successfully'))
  }

  return <AppButton onClick={handleClick}>{$gettext('Set as CLI Default Version')}</AppButton>
}
