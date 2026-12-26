import { useQuery } from '@tanstack/react-query'

import systemctl from '@/api/panel/systemctl'
import { muteAlert } from '@/utils/http'

/** 服务是否运行，同一服务多处使用时共用一次请求，失败原因由 ServiceStatus 等显示 */
export function useServiceRunning(service: string) {
  return useQuery<boolean>({
    queryKey: ['systemctl', 'status', service],
    queryFn: () => muteAlert(() => systemctl.status(service)),
  })
}
