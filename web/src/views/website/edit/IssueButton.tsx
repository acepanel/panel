import { useState } from 'react'

import cert from '@/api/panel/cert'
import AppButton from '@/components/system/AppButton'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'

import DnsModal from './DnsModal'

interface Props {
  domains: string[]
  /** dnsId 只在有泛域名时传入 */
  onIssue: (dnsId?: number) => Promise<unknown>
}

/** 一键签发，有泛域名时先选 DNS */
export default function IssueButton({ domains, onIssue }: Props) {
  const [open, setOpen] = useState(false)
  const [options, setOptions] = useState<{ label: string; value: number }[]>([])

  const handleClick = async () => {
    if (!domains.some((domain) => domain.includes('*'))) {
      await onIssue()
      return
    }
    const { items } = await cert.dns(1, 10000)
    if (items.length === 0) {
      message.error(
        $gettext(
          'Your website contains wildcard domains, which require DNS verification. Please add a DNS provider in Certificate Management first.',
        ),
      )
      return
    }
    setOptions(items.map((item: any) => ({ label: item.name, value: item.id })))
    setOpen(true)
  }

  return (
    <>
      <AppButton onClick={handleClick}>{$gettext('One-click Certificate Issuance')}</AppButton>
      <DnsModal
        open={open}
        onOpenChange={setOpen}
        options={options}
        onSubmit={(dnsId) => {
          setOpen(false)
          void onIssue(dnsId)
        }}
      />
    </>
  )
}
