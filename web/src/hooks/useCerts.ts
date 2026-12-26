import { useQuery } from '@tanstack/react-query'

import cert from '@/api/panel/cert'
import { muteAlert } from '@/utils/http'

/** 证书管理中的全部证书，加载完之前为 undefined */
export function useCerts() {
  const { data, error, refetch } = useQuery({
    queryKey: ['cert', 'certs', 1, 10000],
    queryFn: () => muteAlert(() => cert.certs(1, 10000)),
  })
  return { certs: data?.items as any[] | undefined, error, refetch }
}

/** 已有内容和私钥，可用于部署 */
export const isIssued = (item: any): boolean => !!item.cert && !!item.key
