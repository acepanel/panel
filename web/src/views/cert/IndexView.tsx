import { useQuery } from '@tanstack/react-query'

import cert from '@/api/panel/cert'
import { fetchWebsites } from '@/api/panel/website'
import LoadError from '@/components/system/LoadError'
import PageContainer from '@/components/system/PageContainer'
import { usePageTab } from '@/hooks/usePageTab'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

import AccountView from './AccountView'
import { CertContext, type CertOptions } from './certContext'
import { accountListKey, dnsListKey } from './certs'
import CertView from './CertView'
import DnsView from './DnsView'

export default function IndexView() {
  const [currentTab, setCurrentTab] = usePageTab('cert')

  const algorithms = useQuery({
    queryKey: ['cert', 'algorithms'],
    queryFn: () => muteAlert(() => cert.algorithms()),
  })
  const dnsProviders = useQuery({
    queryKey: ['cert', 'dnsProviders'],
    queryFn: () => muteAlert(() => cert.dnsProviders()),
  })
  const caProviders = useQuery({
    queryKey: ['cert', 'caProviders'],
    queryFn: () => muteAlert(() => cert.caProviders()),
  })
  const websites = useQuery({
    queryKey: ['website', 'fetchWebsites'],
    queryFn: () => muteAlert(() => fetchWebsites()),
  })
  const dns = useQuery({
    queryKey: [...dnsListKey, 1, 10000],
    queryFn: () => muteAlert(() => cert.dns(1, 10000)),
  })
  const accounts = useQuery({
    queryKey: [...accountListKey, 1, 10000],
    queryFn: () => muteAlert(() => cert.accounts(1, 10000)),
  })

  const queries = [algorithms, dnsProviders, caProviders, websites, dns, accounts]
  const error = queries.find((query) => query.error)?.error ?? null
  const retry = () => Promise.all(queries.map((query) => query.error && query.refetch()))

  const caList: any[] = caProviders.data ?? []
  const options: CertOptions = {
    algorithms: algorithms.data ?? [],
    caProviders: caList,
    dnsProviders: dnsProviders.data ?? [],
    websites: (websites.data ?? []).map(({ id, name, domains }) => ({
      label: name,
      value: id,
      domains,
    })),
    dns: (dns.data?.items ?? []).map(({ id, name }: any) => ({ label: name, value: id })),
    accounts: (accounts.data?.items ?? []).map(({ id, email, ca }: any) => ({
      label: `${email} (${caList.find((item) => item.value === ca)?.label ?? ca})`,
      value: id,
    })),
    ready: queries.every((query) => query.data),
    error,
    retry,
  }

  return (
    <PageContainer
      showFooter
      tabs={[
        { key: 'cert', label: $gettext('Certificate') },
        { key: 'account', label: $gettext('Account') },
        { key: 'dns', label: $gettext('DNS') },
      ]}
      activeTab={currentTab}
      onTabChange={setCurrentTab}
    >
      {error && (
        <div className="mb-4">
          <LoadError error={error} onRetry={retry} />
        </div>
      )}
      <CertContext value={options}>
        {currentTab === 'cert' && <CertView />}
        {currentTab === 'account' && <AccountView />}
        {currentTab === 'dns' && <DnsView />}
      </CertContext>
    </PageContainer>
  )
}
