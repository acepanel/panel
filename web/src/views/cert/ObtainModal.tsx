import { Alert, Button, Descriptions, Flex, Form, Radio, Timeline } from 'antd'
import { use, useRef, useState } from 'react'

import cert from '@/api/panel/cert'
import ws from '@/api/ws'
import AddableSelect from '@/components/common/AddableSelect'
import AppModal from '@/components/system/AppModal'
import FormGrid from '@/components/system/FormGrid'
import ModalFooter from '@/components/system/ModalFooter'
import { useAsyncPending } from '@/hooks/useAsyncPending'
import { message } from '@/utils/feedback'
import { $gettext, $pgettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import AccountModal from './AccountModal'
import { CertContext } from './certContext'
import { certListKey, titleWithDomain, updateCert } from './certs'
import DnsModal from './DnsModal'
import { useCertSocket } from './hooks/useCertSocket'
import OptionsGate from './OptionsGate'

export type ObtainMode = 'obtain' | 'renew' | 'refresh'

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 列表行，或刚创建的证书 */
  row: any
  mode?: ObtainMode
  /** 完成后继续部署 */
  onDeploy: () => void
}

const textsOf = (mode: ObtainMode) => {
  switch (mode) {
    case 'renew':
      return {
        title: $gettext('Renew Certificate'),
        action: $gettext('Renewal'),
        success: $gettext('Renewal successful'),
      }
    case 'refresh':
      // 与设置页重签面板证书的同名按钮区分翻译
      return {
        title: $pgettext('cert from path', 'Refresh Certificate'),
        action: $gettext('Refresh'),
        success: $gettext('Refreshed successfully'),
      }
    default:
      return {
        title: $gettext('Issue Certificate'),
        action: $gettext('Issue'),
        success: $gettext('Issuance successful'),
      }
  }
}

export default function ObtainModal({ open, onOpenChange, row, mode = 'obtain', onDeploy }: Props) {
  const [pending, run] = useAsyncPending()

  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={titleWithDomain(textsOf(mode).title, row)}
      // 执行期间不能关闭
      closable={!pending}
      keyboard={!pending}
    >
      <OptionsGate>
        <Content
          row={row}
          mode={mode}
          pending={pending}
          run={run}
          onClose={() => onOpenChange(false)}
          onDeploy={onDeploy}
        />
      </OptionsGate>
    </AppModal>
  )
}

interface ContentProps {
  row: any
  mode: ObtainMode
  pending: boolean
  run: (handler: () => unknown) => Promise<void>
  onClose: () => void
  onDeploy: () => void
}

/** 验证方式选项里的 HTTP 验证，其余为 DNS 编号 */
const HTTP = 0

/** 已删除的账户、DNS 视为未选 */
const existing = (options: { value: number }[], id: number) =>
  options.some(({ value }) => value === id) ? id : null

function Content({ row, mode, pending, run, onClose, onDeploy }: ContentProps) {
  const { accounts, websites, dns } = use(CertContext)
  const { action, success } = textsOf(mode)
  const domains: string[] = row.domains ?? []
  const siteNames = websites
    .filter(({ value }) => row.website_ids?.includes(value))
    .map(({ label }) => label)
  // HTTP 验证需要关联网站，且不支持泛域名
  const httpUsable = row.website_ids?.length > 0 && !domains.some((domain) => domain.includes('*'))

  const [type, setType] = useState('auto')
  const [account, setAccount] = useState(existing(accounts, row.account_id))
  const [method, setMethod] = useState(existing(dns, row.dns_id) ?? (httpUsable ? HTTP : null))
  // 失败过，或缺少账户、验证方式时才需要选择
  const [choosing, setChoosing] = useState(account === null || method === null)
  const [logs, setLogs] = useState<string[]>([])
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const saved = useRef({ account_id: account, dns_id: method || null })
  const follow = useCertSocket()
  const locked = pending || done

  const obtain = async () => {
    const target = { account_id: account, dns_id: method || null }
    if (target.account_id !== saved.current.account_id || target.dns_id !== saved.current.dns_id) {
      await muteAlert(() => updateCert(row, target))
      saved.current = target
      void queryClient.invalidateQueries({ queryKey: certListKey })
    }
    // 刷新共用续签接口，后端按证书来源处理
    const connecting = mode === 'obtain' ? ws.certObtain(row.id) : ws.certRenew(row.id)
    await follow(connecting, (msg) => setLogs((prev) => [...prev, msg]))
  }

  const clearResult = () => {
    setLogs([])
    setError('')
  }

  const handleType = (value: string) => {
    setType(value)
    clearResult()
  }

  const handleSubmit = async () => {
    clearResult()
    try {
      if (type === 'auto') await obtain()
      else await muteAlert(() => cert.obtainSelfSigned(row.id))
    } catch (e) {
      // 断开时抛出的是事件，没有原因
      setError(e instanceof Error ? e.message : $gettext('WebSocket connection failed'))
      setChoosing(true)
      return
    }
    setDone(true)
    void queryClient.invalidateQueries({ queryKey: certListKey })
    message.success(success)
  }

  const optionOf = (options: { label: string; value: number }[], id: number | null) =>
    options.find(({ value }) => value === id)?.label ?? '-'

  const methodText = () => {
    if (method === HTTP) return `HTTP - ${siteNames.join(', ')}`
    return `DNS - ${optionOf(dns, method)}`
  }

  const details = () => {
    if (mode === 'refresh') {
      return [
        { key: 'cert', label: $gettext('Certificate Path'), children: row.cert_path },
        { key: 'key', label: $gettext('Private Key Path'), children: row.key_path },
      ]
    }
    if (choosing) return []
    return [
      { key: 'account', label: $gettext('Account'), children: optionOf(accounts, account) },
      { key: 'method', label: $gettext('Verification Method'), children: methodText() },
    ]
  }

  return (
    <Form layout="vertical">
      <Descriptions
        size="small"
        column={1}
        className="mb-4"
        items={[
          { key: 'domains', label: $gettext('Domain'), children: domains.join(', ') || '-' },
          ...details(),
        ]}
      />
      {mode === 'obtain' && (
        <Form.Item label={$gettext('Issuance Mode')}>
          <Radio.Group
            optionType="button"
            value={type}
            onChange={(e) => handleType(e.target.value)}
            disabled={locked}
            options={[
              { label: $gettext('Automatic'), value: 'auto' },
              { label: $gettext('Self-signed'), value: 'self-signed' },
            ]}
          />
        </Form.Item>
      )}
      {choosing && mode !== 'refresh' && type === 'auto' && (
        <FormGrid columns={2}>
          <Form.Item label={$gettext('Account')}>
            <AddableSelect
              modal={AccountModal}
              value={account}
              onChange={setAccount}
              disabled={locked}
              placeholder={$gettext('Select account for certificate issuance')}
              options={accounts}
            />
          </Form.Item>
          <Form.Item label={$gettext('Verification Method')}>
            <AddableSelect
              modal={DnsModal}
              value={method}
              onChange={setMethod}
              disabled={locked}
              placeholder={$gettext('Select DNS for certificate issuance')}
              options={[
                { label: 'HTTP', value: HTTP, disabled: !httpUsable },
                ...dns.map(({ label, value }) => ({ label: `DNS - ${label}`, value })),
              ]}
            />
          </Form.Item>
        </FormGrid>
      )}
      {(logs.length > 0 || done) && (
        <Timeline
          items={[
            ...logs.map((content, index) => ({
              content,
              color: 'green',
              loading: pending && index === logs.length - 1,
            })),
            ...(done ? [{ content: success, color: 'green' }] : []),
          ]}
        />
      )}
      {error && (
        <Alert showIcon type="error" title={<div className="whitespace-pre-wrap">{error}</div>} />
      )}
      {done ? (
        <Flex justify="end" gap="small" className="mt-6">
          {/* 续签、刷新后会自动部署到关联网站 */}
          {mode === 'obtain' && <Button onClick={onDeploy}>{$gettext('Deploy')}</Button>}
          <Button type="primary" onClick={onClose}>
            {$gettext('Close')}
          </Button>
        </Flex>
      ) : (
        <ModalFooter
          okText={error ? $gettext('Retry') : action}
          cancelDisabled={pending}
          onOk={() => run(handleSubmit)}
          onCancel={onClose}
        />
      )}
    </Form>
  )
}
