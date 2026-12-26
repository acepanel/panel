import { useQuery } from '@tanstack/react-query'

import notify from '@/api/panel/notify'
import { muteAlert } from '@/utils/http'

/** 全部通知渠道，含停用的 */
export const useChannels = () =>
  useQuery<any[]>({
    queryKey: ['notify', 'allChannels'],
    queryFn: () => muteAlert(() => notify.allChannels()),
  })
