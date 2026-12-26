import { Select } from 'antd'

import LoadError from '@/components/system/LoadError'
import { isIssued, useCerts } from '@/hooks/useCerts'
import { formatDateTime } from '@/utils/common'
import { $gettext } from '@/utils/gettext'

interface CertSelectProps {
  id?: string
  /** 0 为不绑定 */
  value?: number
  onChange?: (value: number) => void
  /** 不绑定时的选项文案 */
  emptyText: string
}

/** 选择证书管理中已签发的证书 */
export default function CertSelect({ value, emptyText, ...props }: CertSelectProps) {
  const { certs, error, refetch } = useCerts()

  if (error) return <LoadError error={error} onRetry={refetch} />

  return (
    <Select
      {...props}
      className="w-full"
      loading={!certs}
      // 选项加载完之前不显示编号
      value={certs && value}
      options={[
        { label: emptyText, value: 0 },
        ...(certs ?? []).filter(isIssued).map(({ id, domains, not_after }) => ({
          label: `${domains?.join(', ') || '-'} (${$gettext('expires %{ date }', { date: formatDateTime(not_after, 'YYYY-MM-DD') })})`,
          value: id,
        })),
      ]}
    />
  )
}
