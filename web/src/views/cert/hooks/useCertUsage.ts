import { useQuery } from '@tanstack/react-query'

import cert from '@/api/panel/cert'
import { muteAlert } from '@/utils/http'

import { certListKey } from '../certs'

/** 按账户或 DNS 查所用证书的域名，每张证书取第一个域名 */
export function useCertUsage(field: 'account_id' | 'dns_id') {
  const { data, error, refetch } = useQuery({
    queryKey: [...certListKey, 1, 10000],
    queryFn: () => muteAlert(() => cert.certs(1, 10000)),
  })
  const certs: any[] = data?.items ?? []

  const usedBy = (id: number): string[] =>
    certs.filter((item) => item[field] === id).map((item) => item.domains?.[0] ?? String(item.id))

  return { usedBy, error, refetch }
}
