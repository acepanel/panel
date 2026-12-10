<script setup lang="ts">
defineOptions({
  name: 'cert-index',
})

import { NButton } from 'naive-ui'
import { useGettext } from 'vue3-gettext'

import app from '@/api/panel/app'
import cert from '@/api/panel/cert'
import website from '@/api/panel/website'
import { useBus } from '@/components/system/composables/useBus'
import { WEBSERVER_SLUGS } from '@/utils'
import AccountModal from '@/views/cert/AccountModal.vue'
import AccountView from '@/views/cert/AccountView.vue'
import CertModal from '@/views/cert/CertModal.vue'
import CertView from '@/views/cert/CertView.vue'
import DnsModal from '@/views/cert/DnsModal.vue'
import DnsView from '@/views/cert/DnsView.vue'
import UploadCertModal from '@/views/cert/UploadCertModal.vue'

const { $gettext } = useGettext()
const currentTab = ref('cert')

const uploadCert = ref(false)
const createCert = ref(false)
const createDNS = ref(false)
const createAccount = ref(false)

// 算法、服务商和网站不会因证书页的操作而变化，进入页面时加载一次
const { data: algorithms } = useRequest(cert.algorithms, { initialData: [] })
const { data: dnsProviders } = useRequest(cert.dnsProviders, { initialData: [] })
const { data: caProviders } = useRequest(cert.caProviders, { initialData: [] })

const websites = ref<any[]>([])
useRequest(app.isInstalled(WEBSERVER_SLUGS)).onSuccess(({ data }) => {
  if (!data) return
  useRequest(website.list('all', 1, 10000)).onSuccess(({ data }) => {
    websites.value = data.items.map((item: any) => ({
      label: item.name,
      value: item.id,
      domains: item.domains,
    }))
  })
})

// DNS 和账号随各自的增删改刷新
const { data: dnsList, send: refreshDns } = useRequest(() => cert.dns(1, 10000), {
  initialData: { items: [] },
})
const dns = computed(() =>
  dnsList.value.items.map((item: any) => ({ label: item.name, value: item.id })),
)
useBus('cert:refresh-dns', refreshDns)

const { data: accountList, send: refreshAccounts } = useRequest(() => cert.accounts(1, 10000), {
  initialData: { items: [] },
})
const accounts = computed(() =>
  accountList.value.items.map((item: any) => {
    const caLabel = caProviders.value.find((ca: any) => ca.value === item.ca)?.label
    return { label: `${item.email} (${caLabel ?? item.ca})`, value: item.id }
  }),
)
useBus('cert:refresh-account', refreshAccounts)
</script>

<template>
  <PageContainer :show-footer="true">
    <template #tabs>
      <n-tabs v-model:value="currentTab" animated>
        <n-tab name="cert" :tab="$gettext('Certificate')" />
        <n-tab name="account" :tab="$gettext('Account')" />
        <n-tab name="dns" :tab="$gettext('DNS')" />
      </n-tabs>
    </template>
    <n-flex vertical>
      <n-flex>
        <n-button v-if="currentTab == 'cert'" type="success" @click="uploadCert = true">
          {{ $gettext('Upload Certificate') }}
        </n-button>
        <n-button v-if="currentTab == 'cert'" type="primary" @click="createCert = true">
          {{ $gettext('Create Certificate') }}
        </n-button>
        <n-button v-if="currentTab == 'account'" type="primary" @click="createAccount = true">
          {{ $gettext('Create Account') }}
        </n-button>
        <n-button v-if="currentTab == 'dns'" type="primary" @click="createDNS = true">
          {{ $gettext('Create DNS') }}
        </n-button>
      </n-flex>
      <cert-view
        v-if="currentTab == 'cert'"
        :accounts="accounts"
        :algorithms="algorithms"
        :websites="websites"
        :dns="dns"
      />
      <account-view
        v-if="currentTab == 'account'"
        :ca-providers="caProviders"
        :algorithms="algorithms"
      />
      <dns-view v-if="currentTab == 'dns'" :dns-providers="dnsProviders" />
    </n-flex>
  </PageContainer>
  <upload-cert-modal v-model:show="uploadCert" />
  <cert-modal
    v-model:show="createCert"
    :accounts="accounts"
    :algorithms="algorithms"
    :websites="websites"
    :dns="dns"
  />
  <dns-modal v-model:show="createDNS" :dns-providers="dnsProviders" />
  <account-modal
    v-model:show="createAccount"
    :ca-providers="caProviders"
    :algorithms="algorithms"
  />
</template>
