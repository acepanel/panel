import { CopyOutlined, DownloadOutlined, EyeOutlined, ReloadOutlined } from '@ant-design/icons'
import { useMutation, useQuery } from '@tanstack/react-query'
import {
  Alert,
  Button,
  Flex,
  Form,
  Input,
  InputNumber,
  Select,
  Skeleton,
  Space,
  Typography,
} from 'antd'
import { useState } from 'react'

import toolboxSSH from '@/api/panel/toolbox-ssh'
import PasswordInput from '@/components/common/PasswordInput'
import ServiceStatus from '@/components/common/ServiceStatus'
import AppButton from '@/components/system/AppButton'
import AppModal from '@/components/system/AppModal'
import AppSwitch from '@/components/system/AppSwitch'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import FormSection from '@/components/system/FormSection'
import LoadError from '@/components/system/LoadError'
import LoadState from '@/components/system/LoadState'
import SaveField from '@/components/system/SaveField'
import { copyText } from '@/utils/clipboard'
import { confirmAction } from '@/utils/confirm'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

interface SshInfo {
  service: string
  port: number
  password_auth: boolean
  pubkey_auth: boolean
  root_login: string
}

const infoKey = ['toolbox-ssh', 'info']
const rootKeyKey = ['toolbox-ssh', 'rootKey']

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
  const [keyOpen, setKeyOpen] = useState(false)
  // 没有私钥时为空字符串
  const {
    data: rootKey,
    error,
    refetch,
  } = useQuery<string>({
    queryKey: rootKeyKey,
    queryFn: () => muteAlert(() => toolboxSSH.rootKey()),
  })

  const handleGenerate = async () => {
    const key = await toolboxSSH.generateRootKey()
    queryClient.setQueryData(rootKeyKey, key)
    message.success($gettext('SSH key generated'))
    setKeyOpen(true)
  }

  const handleCopy = () => copyText(rootKey!)

  const actions = () => {
    if (rootKey === undefined) {
      return error ? <LoadError error={error} onRetry={refetch} /> : <Skeleton.Button active />
    }
    if (!rootKey) return <AppButton onClick={handleGenerate}>{$gettext('Generate')}</AppButton>
    return (
      <Flex wrap gap="small">
        <Button icon={<EyeOutlined />} onClick={() => setKeyOpen(true)}>
          {$gettext('View Key')}
        </Button>
        <Button icon={<DownloadOutlined />} onClick={() => downloadKey(rootKey)}>
          {$gettext('Download')}
        </Button>
      </Flex>
    )
  }

  return (
    <>
      <Form.Item
        layout="vertical"
        label={$gettext('Root SSH Key')}
        extra={$gettext('Use key login with password disabled for higher security')}
      >
        {actions()}
      </Form.Item>
      <AppModal
        open={keyOpen}
        onOpenChange={setKeyOpen}
        size="sm"
        mask={{ closable: true }}
        title={$gettext('Root Private Key')}
      >
        {rootKey && (
          <Flex vertical gap="medium">
            <Alert
              showIcon
              type="warning"
              title={$gettext(
                'This is the private key of the root user. Keep it safe and use it to login to this server.',
              )}
            />
            <Input.TextArea readOnly rows={10} className="font-mono" value={rootKey} />
            <Typography.Text copyable code>
              {sshCommand(info, info.port, `-i ${keyFileName(rootKey)} `)}
            </Typography.Text>
            <Flex wrap gap="small">
              <ConfirmDialog
                type="danger"
                content={$gettext(
                  'The current private key file on the server will be overwritten and cannot be recovered. Download it first if it is still in use.',
                )}
                okText={$gettext('Regenerate')}
                onConfirm={handleGenerate}
              >
                <AppButton danger>{$gettext('Regenerate')}</AppButton>
              </ConfirmDialog>
              <Flex wrap gap="small" className="ms-auto">
                <AppButton icon={<CopyOutlined />} onClick={handleCopy}>
                  {$gettext('Copy')}
                </AppButton>
                <Button
                  type="primary"
                  icon={<DownloadOutlined />}
                  onClick={() => downloadKey(rootKey)}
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

const keyFileName = (key: string) => {
  if (key.includes('RSA PRIVATE KEY')) return 'id_rsa'
  if (!key.includes('OPENSSH PRIVATE KEY')) return 'id_key'
  // OpenSSH 格式不在首行写明算法
  return atob(key.replace(/-----.*?-----|\s/g, '')).includes('ssh-rsa') ? 'id_rsa' : 'id_ed25519'
}

function downloadKey(key: string) {
  const url = URL.createObjectURL(new Blob([key], { type: 'application/octet-stream' }))
  const link = document.createElement('a')
  link.href = url
  link.download = keyFileName(key)
  link.click()
  URL.revokeObjectURL(url)
}
