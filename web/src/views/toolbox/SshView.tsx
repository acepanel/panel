import { CopyOutlined, DownloadOutlined, EyeOutlined, ReloadOutlined } from '@ant-design/icons'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Alert, Button, Flex, Form, Input, InputNumber, Select, Space, Typography } from 'antd'
import { useState } from 'react'

import toolboxSSH, { type RootKeyType } from '@/api/panel/toolbox-ssh'
import PasswordInput from '@/components/common/PasswordInput'
import ServiceStatus from '@/components/common/ServiceStatus'
import AppButton from '@/components/system/AppButton'
import AppModal from '@/components/system/AppModal'
import AppSwitch from '@/components/system/AppSwitch'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import FormSection from '@/components/system/FormSection'
import LoadState from '@/components/system/LoadState'
import SaveField from '@/components/system/SaveField'
import { copyText } from '@/utils/clipboard'
import { confirmAction } from '@/utils/confirm'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

interface RootKeyInfo {
  key_type: RootKeyType
  filename: string
  exists: boolean
  can_generate: boolean
}

interface SshInfo {
  service: string
  port: number
  password_auth: boolean
  pubkey_auth: boolean
  root_login: string
  root_keys: RootKeyInfo[]
}

const infoKey = ['toolbox-ssh', 'info']
const keyLabels: Record<RootKeyType, string> = {
  ed25519: 'Ed25519',
  rsa: 'RSA-4096',
  'mldsa44-ed25519': 'ML-DSA-44 + Ed25519',
  'mldsa87-p384': 'ML-DSA-87 + P-384',
}

/** 用面板当前的访问地址拼出连接命令 */
const sshCommand = (info: SshInfo, port: number, option = '') => {
  const user = info.root_login === 'no' ? 'user' : 'root'
  return `ssh ${option}-p ${port} ${user}@${location.hostname.replace(/^\[|\]$/g, '')}`
}

/** 关闭一种登录方式前确认，避免无法再登录 */
const confirmDisable = (title: string, onConfirm: () => Promise<unknown>) =>
  confirmAction({
    title,
    okText: $gettext('Disable'),
    content: $gettext(
      'New SSH connections will no longer be able to log in this way. Make sure you have another way to log in.',
    ),
    onConfirm,
  })

export default function SshView() {
  const {
    data: info,
    error,
    refetch,
  } = useQuery<SshInfo>({
    queryKey: infoKey,
    queryFn: () => muteAlert(() => toolboxSSH.info()),
  })
  if (!info) return <LoadState error={error} onRetry={refetch} />

  return (
    <Flex vertical gap="medium">
      <ServiceStatus service={info.service} />
      <FormSection title={$gettext('Basic Settings')}>
        <PortSetting info={info} />
        <AuthSettings info={info} />
      </FormSection>
    </Flex>
  )
}

function PortSetting({ info }: { info: SshInfo }) {
  const handleSave = (port: number) =>
    confirmAction({
      title: `${$gettext('SSH Port')} ${info.port} → ${port}`,
      okText: $gettext('Save'),
      content: (
        <>
          {$gettext(
            'New connections must use the command below. If your cloud provider has a security group, allow the new port there first.',
          )}
          <Typography.Paragraph copyable code className="mt-2 mb-0">
            {sshCommand(info, port)}
          </Typography.Paragraph>
        </>
      ),
      onConfirm: async () => {
        await toolboxSSH.updatePort(port)
        await queryClient.invalidateQueries({ queryKey: infoKey })
        message.success($gettext('SSH port updated'))
      },
    })

  return (
    <SaveField
      label={$gettext('SSH Port')}
      extra={$gettext('Current SSH port, default is 22')}
      rules={[{ required: true }]}
      saved={info.port}
      onSave={handleSave}
    >
      <PortInput />
    </SaveField>
  )
}

interface PortInputProps {
  id?: string
  value?: number | null
  onChange?: (port: number | null) => void
}

/** 端口输入框，可随机取一个高位端口 */
function PortInput({ id, value, onChange }: PortInputProps) {
  const handleRandom = () => onChange?.(Math.floor(Math.random() * (65535 - 10000 + 1)) + 10000)

  return (
    <Space.Compact block>
      <InputNumber
        id={id}
        className="w-full"
        min={1}
        max={65535}
        controls={false}
        value={value}
        onChange={onChange}
      />
      <Button
        icon={<ReloadOutlined />}
        title={$gettext('Random Port')}
        aria-label={$gettext('Random Port')}
        onClick={handleRandom}
      />
    </Space.Compact>
  )
}

function AuthSettings({ info }: { info: SshInfo }) {
  const updatePasswordAuth = async (enabled: boolean) => {
    await toolboxSSH.updatePasswordAuth(enabled)
    await queryClient.invalidateQueries({ queryKey: infoKey })
    message.success($gettext('Password authentication updated'))
  }

  const updatePubkeyAuth = async (enabled: boolean) => {
    await toolboxSSH.updatePubkeyAuth(enabled)
    await queryClient.invalidateQueries({ queryKey: infoKey })
    message.success($gettext('Key authentication updated'))
  }

  const handlePasswordAuth = (enabled: boolean) =>
    enabled
      ? updatePasswordAuth(true)
      : confirmDisable($gettext('Password Login'), () => updatePasswordAuth(false))

  const handlePubkeyAuth = (enabled: boolean) =>
    enabled
      ? updatePubkeyAuth(true)
      : confirmDisable($gettext('Key Login'), () => updatePubkeyAuth(false))

  return (
    <>
      <Form.Item
        layout="vertical"
        label={$gettext('Password Login')}
        extra={$gettext('Allow password authentication for SSH login')}
      >
        <AppSwitch value={info.password_auth} onChange={handlePasswordAuth} />
      </Form.Item>
      <Form.Item
        layout="vertical"
        label={$gettext('Key Login')}
        extra={$gettext('Allow key authentication for SSH login')}
      >
        <AppSwitch value={info.pubkey_auth} onChange={handlePubkeyAuth} />
      </Form.Item>
      <Form.Item
        layout="vertical"
        label={$gettext('Root Login Policy')}
        extra={$gettext('Control how root user can login via SSH')}
      >
        <RootLoginSelect value={info.root_login} />
      </Form.Item>
      <RootPassword />
      <RootKey info={info} />
    </>
  )
}

function RootLoginSelect({ value }: { value: string }) {
  const { mutate, isPending } = useMutation({
    mutationFn: async (mode: string) => {
      const update = async () => {
        await toolboxSSH.updateRootLogin(mode)
        await queryClient.invalidateQueries({ queryKey: infoKey })
        message.success($gettext('Root login setting updated'))
      }
      await (mode === 'no' ? confirmDisable($gettext('Disable SSH login'), update) : update())
    },
  })

  return (
    <Select
      value={value}
      loading={isPending}
      disabled={isPending}
      options={[
        { label: $gettext('Allow SSH login'), value: 'yes' },
        { label: $gettext('Disable SSH login'), value: 'no' },
        { label: $gettext('Only allow key login'), value: 'prohibit-password' },
        {
          label: $gettext('Only allow key login with predefined commands'),
          value: 'forced-commands-only',
        },
      ]}
      onChange={(mode) => mutate(mode)}
    />
  )
}

function RootPassword() {
  // 改完后保留在输入框里，生成的密码还能复制
  const [saved, setSaved] = useState('')

  const handleSave = async (password: string) => {
    await toolboxSSH.updateRootPassword(password)
    setSaved(password)
    message.success($gettext('Root password updated'))
  }

  return (
    <SaveField
      label={$gettext('Reset Root Password')}
      extra={$gettext('Use a complex password. Field clears after refresh.')}
      rules={[{ required: true, message: $gettext('Please enter a password') }]}
      saved={saved}
      onSave={handleSave}
    >
      <PasswordInput placeholder={$gettext('Enter new password')} />
    </SaveField>
  )
}

function RootKey({ info }: { info: SshInfo }) {
  const [selected, setSelected] = useState<RootKeyType>(
    () => info.root_keys.find((key) => key.exists)?.key_type ?? 'ed25519',
  )
  const [privateKey, setPrivateKey] = useState('')
  const current = info.root_keys.find((key) => key.key_type === selected)!
  const { key_type: type, filename, exists, can_generate: canGenerate } = current

  // 私钥只在用户主动查看时读取，不进入查询缓存
  const { mutateAsync: handleKey, isPending } = useMutation({
    mutationFn: async (action: 'generate' | 'regenerate' | 'view' | 'download') => {
      if (action === 'generate' || action === 'regenerate') {
        const key = await toolboxSSH.generateRootKey(type, action === 'regenerate')
        setPrivateKey(key)
        message.success($gettext('SSH key generated'))
        await queryClient.invalidateQueries({ queryKey: infoKey })
        return
      }

      const key = await toolboxSSH.rootKey(type)
      if (!key) {
        await queryClient.invalidateQueries({ queryKey: infoKey })
        message.warning($gettext('SSH key not found'))
        return
      }
      if (action === 'download') downloadKey(key, filename)
      else setPrivateKey(key)
    },
  })

  return (
    <>
      <Form.Item
        layout="vertical"
        label={$gettext('Root SSH Key')}
        extra={
          type === 'mldsa87-p384'
            ? $gettext(
                'Both the SSH client and server must support this key type. The built-in SSH terminal and SFTP do not yet support ML-DSA-87 + P-384.',
              )
            : type === 'mldsa44-ed25519'
              ? $gettext(
                  'Both the SSH client and server must support this key type. Check compatibility before disabling password login.',
                )
              : $gettext('Use key login with password disabled for higher security')
        }
      >
        <Flex wrap gap="small">
          <Select
            aria-label={$gettext('Key Type')}
            className="min-w-48 flex-1"
            value={type}
            options={info.root_keys.map((key) => ({
              label:
                key.can_generate || key.exists
                  ? keyLabels[key.key_type]
                  : `${keyLabels[key.key_type]} (${$gettext('Unsupported')})`,
              value: key.key_type,
              disabled: !key.can_generate && !key.exists,
            }))}
            disabled={isPending}
            onChange={setSelected}
          />
          {exists ? (
            <>
              <AppButton
                disabled={isPending}
                icon={<EyeOutlined />}
                onClick={() => handleKey('view')}
              >
                {$gettext('View Key')}
              </AppButton>
              <AppButton
                disabled={isPending}
                icon={<DownloadOutlined />}
                onClick={() => handleKey('download')}
              >
                {$gettext('Download')}
              </AppButton>
            </>
          ) : (
            <AppButton disabled={!canGenerate || isPending} onClick={() => handleKey('generate')}>
              {$gettext('Generate')}
            </AppButton>
          )}
        </Flex>
      </Form.Item>
      <AppModal
        open={!!privateKey}
        onOpenChange={() => setPrivateKey('')}
        size="sm"
        mask={{ closable: true }}
        title={`${$gettext('Root Private Key')} · ${filename}`}
      >
        {privateKey && (
          <Flex vertical gap="medium">
            <Alert
              showIcon
              type="warning"
              title={$gettext(
                'This is the private key of the root user. Keep it safe and use it to login to this server.',
              )}
            />
            <Input.TextArea readOnly rows={10} className="font-mono" value={privateKey} />
            <Typography.Text copyable code>
              {sshCommand(info, info.port, `-i ${filename} `)}
            </Typography.Text>
            <Flex wrap gap="small">
              {canGenerate && (
                <ConfirmDialog
                  type="danger"
                  content={$gettext(
                    'Replace %{ filename } and its public key? Back up the private key first. Previously authorized keys remain valid.',
                    { filename },
                  )}
                  okText={$gettext('Regenerate')}
                  onConfirm={() => handleKey('regenerate')}
                >
                  <AppButton danger disabled={isPending}>
                    {$gettext('Regenerate')}
                  </AppButton>
                </ConfirmDialog>
              )}
              <Flex wrap gap="small" className="ms-auto">
                <AppButton icon={<CopyOutlined />} onClick={() => copyText(privateKey)}>
                  {$gettext('Copy')}
                </AppButton>
                <Button
                  type="primary"
                  icon={<DownloadOutlined />}
                  onClick={() => downloadKey(privateKey, filename)}
                >
                  {$gettext('Download Private Key')}
                </Button>
              </Flex>
            </Flex>
          </Flex>
        )}
      </AppModal>
    </>
  )
}

function downloadKey(key: string, filename: string) {
  const url = URL.createObjectURL(new Blob([key], { type: 'application/octet-stream' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  link.click()
  URL.revokeObjectURL(url)
}
