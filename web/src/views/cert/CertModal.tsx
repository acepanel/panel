import { Form, Input, Radio, Select } from 'antd'
import { use, useRef } from 'react'

import cert from '@/api/panel/cert'
import AddableSelect from '@/components/common/AddableSelect'
import ListInput from '@/components/common/ListInput'
import PairInput, { type Pair } from '@/components/common/PairInput'
import AppModal from '@/components/system/AppModal'
import FormGrid from '@/components/system/FormGrid'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'
import { requiredList } from '@/utils/rules'

import AccountModal from './AccountModal'
import { CertContext, type CertOptions } from './certContext'
import { certListKey, isDomainCovered, titleWithDomain } from './certs'
import DnsModal from './DnsModal'
import OptionsGate from './OptionsGate'
import UploadFields from './UploadFields'

interface FormProps {
  /** 编辑时传入的列表行 */
  editItem?: any
  /** 创建后返回新证书 */
  onCreated?: (row: any) => void
}

interface Props extends FormProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export default function CertModal({ open, onOpenChange, ...props }: Props) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      title={
        props.editItem
          ? titleWithDomain($gettext('Edit Certificate'), props.editItem)
          : $gettext('Create Certificate')
      }
    >
      <OptionsGate>
        <CertForm {...props} onClose={() => onOpenChange(false)} />
      </OptionsGate>
    </AppModal>
  )
}

const defaultModel = {
  domains: [] as string[],
  alias: [] as Pair[],
  type: 'P384',
  dns_id: null as number | null,
  account_id: null as number | null,
  website_ids: [] as number[],
  auto_renewal: true,
}

type Model = typeof defaultModel

// 证书、私钥、部署脚本只有更新接口接收
const fromItem = (item: any): Model & Record<string, unknown> => ({
  domains: item.domains ?? [],
  alias: Object.entries<string>(item.alias ?? {}).map(([key, value]) => ({ key, value })),
  type: item.type,
  dns_id: item.dns_id || null,
  account_id: item.account_id || null,
  website_ids: item.website_ids ?? [],
  auto_renewal: item.auto_renewal,
  cert: item.cert,
  key: item.key,
  cert_path: item.cert_path,
  key_path: item.key_path,
  script: item.script,
})

const toPayload = ({ domains, alias, ...values }: Model) => ({
  domains: domains.filter(Boolean),
  ...values,
  alias: Object.fromEntries(
    alias.filter(({ key, value }) => key && value).map(({ key, value }) => [key, value]),
  ),
})

function CertForm({ editItem, onCreated, onClose }: FormProps & { onClose: () => void }) {
  const { websites, accounts } = use(CertContext)
  const [form] = Form.useForm<Model>()
  const selected = useRef<number[]>([])
  const uploaded = editItem?.type === 'upload'

  const handleSubmit = async () => {
    const payload = toPayload(form.getFieldsValue(true))
    const created = editItem
      ? await cert.certUpdate(editItem.id, payload)
      : await cert.certCreate(payload)
    void queryClient.invalidateQueries({ queryKey: certListKey })
    message.success(editItem ? $gettext('Saved successfully') : $gettext('Created successfully'))
    onClose()
    onCreated?.({ ...created, ...payload })
  }

  // 选中网站时并入它的域名，取消时移除
  const handleWebsites = (ids: number[]) => {
    const domainsOf = (list: number[]) =>
      list.flatMap((id) => websites.find(({ value }) => value === id)?.domains ?? [])
    const previous = selected.current
    const kept = domainsOf(ids)
    const removed = domainsOf(previous.filter((id) => !ids.includes(id))).filter(
      (domain) => !kept.includes(domain),
    )
    selected.current = ids

    const domains: string[] = form
      .getFieldValue('domains')
      .filter((domain: string) => domain && !removed.includes(domain))
    for (const domain of domainsOf(ids.filter((id) => !previous.includes(id)))) {
      if (!domains.some((name) => isDomainCovered(name, domain))) domains.push(domain)
    }
    form.setFieldValue('domains', domains)
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={
        editItem ? fromItem(editItem) : { ...defaultModel, account_id: accounts[0]?.value ?? null }
      }
    >
      <Form.Item
        name="website_ids"
        label={$gettext('Website')}
        extra={
          !uploaded &&
          $gettext(
            'You can automatically issue and deploy certificates by selecting either Website or DNS, or you can manually enter domain names and set up DNS resolution to issue certificates',
          )
        }
      >
        <Select
          mode="multiple"
          allowClear
          showSearch={{ optionFilterProp: 'label' }}
          placeholder={$gettext('Select websites for certificate deployment')}
          options={websites}
          // 已有证书的域名以证书为准
          onChange={editItem ? undefined : handleWebsites}
        />
      </Form.Item>
      {uploaded ? <UploadFields /> : <IssueFields editing={!!editItem} />}
      <ModalFooter
        okText={editItem ? undefined : $gettext('Create')}
        onOk={handleSubmit}
        onCancel={onClose}
      />
    </Form>
  )
}

/** 由 CA 签发的证书才有的字段 */
function IssueFields({ editing }: { editing: boolean }) {
  const { algorithms, accounts, dns } = use(CertContext)

  return (
    <>
      <Form.Item name="domains" label={$gettext('Domain')} rules={[requiredList()]}>
        <ListInput min={1} placeholder="example.com" />
      </Form.Item>
      <FormGrid columns={2}>
        <Form.Item name="account_id" label={$gettext('Account')}>
          <AddableSelect
            modal={AccountModal}
            allowClear
            placeholder={$gettext('Select account for certificate issuance')}
            options={accounts}
          />
        </Form.Item>
        <DnsField options={dns} />
      </FormGrid>
      <AliasField />
      <Form.Item name="type" label={$gettext('Key Type')} rules={[{ required: true }]}>
        <Radio.Group optionType="button" options={algorithms} />
      </Form.Item>
      {editing && (
        <Form.Item
          name="script"
          label={$gettext('Deployment Script')}
          extra={$gettext(
            'The {cert} and {key} in the script will be replaced with the certificate and private key content',
          )}
        >
          <Input.TextArea className="font-mono" autoSize={{ minRows: 5, maxRows: 10 }} />
        </Form.Item>
      )}
    </>
  )
}

/** 有泛域名而没选 DNS 时签发会失败，提前说明 */
function DnsField({ options }: { options: CertOptions['dns'] }) {
  const domains: string[] = Form.useWatch('domains') ?? []
  const dnsId = Form.useWatch('dns_id')
  const needed = !dnsId && domains.some((domain) => domain?.includes('*'))

  return (
    <Form.Item
      name="dns_id"
      label={$gettext('DNS')}
      validateStatus={needed ? 'warning' : undefined}
      extra={
        needed &&
        $gettext(
          'Your website contains wildcard domains (e.g. *.example.com), which require DNS verification to issue certificates.',
        )
      }
    >
      <AddableSelect
        modal={DnsModal}
        allowClear
        placeholder={$gettext('Select DNS for certificate issuance')}
        options={options}
      />
    </Form.Item>
  )
}

function AliasField() {
  const dnsId = Form.useWatch('dns_id')
  if (!dnsId) return null

  return (
    <Form.Item name="alias" label={$gettext('DNS Alias')}>
      <PairInput
        separator="→"
        keyPlaceholder={$gettext('Original domain, e.g. example.com')}
        valuePlaceholder={$gettext('Alias record, e.g. _acme-challenge.delegated.com')}
      />
    </Form.Item>
  )
}
