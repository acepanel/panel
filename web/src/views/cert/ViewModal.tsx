import { CopyOutlined } from '@ant-design/icons'
import { Flex } from 'antd'

import CertSummary from '@/components/common/CertSummary'
import CommonEditor from '@/components/common/CommonEditor'
import AppButton from '@/components/system/AppButton'
import AppModal from '@/components/system/AppModal'
import { copyText } from '@/utils/clipboard'
import { formatDateTime } from '@/utils/common'
import { $gettext } from '@/utils/gettext'

import { titleWithDomain } from './certs'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 列表行 */
  row: any
}

export default function ViewModal({ open, onOpenChange, row }: Props) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      mask={{ closable: true }}
      title={titleWithDomain($gettext('View Certificate'), row)}
    >
      <Content row={row} />
    </AppModal>
  )
}

function Content({ row }: { row: any }) {
  return (
    <>
      <CertSummary
        notBefore={formatDateTime(row.not_before)}
        notAfter={formatDateTime(row.not_after)}
        issuer={row.issuer}
        domains={row.dns_names ?? row.domains ?? []}
      />
      <Flex vertical gap="medium">
        <PemBlock title={$gettext('Certificate')} value={row.cert} height="22vh" />
        <PemBlock title={$gettext('Private Key')} value={row.key} height="15vh" />
      </Flex>
    </>
  )
}

function PemBlock({ title, value, height }: { title: string; value: string; height: string }) {
  return (
    <div>
      <Flex align="center" justify="space-between" className="mb-2">
        <span className="font-semibold">{title}</span>
        <AppButton size="small" icon={<CopyOutlined />} onClick={() => copyText(value)}>
          {$gettext('Copy')}
        </AppButton>
      </Flex>
      <CommonEditor readOnly value={value} height={height} />
    </div>
  )
}
