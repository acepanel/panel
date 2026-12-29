import {
  KeyOutlined,
  LockOutlined,
  MobileOutlined,
  SafetyOutlined,
  UserOutlined,
} from '@ant-design/icons'
import { browserSupportsWebAuthn, startAuthentication } from '@simplewebauthn/browser'
import { useMutation, useQuery } from '@tanstack/react-query'
import { useLocalStorageState } from 'ahooks'
import {
  Alert,
  Button,
  Card,
  Checkbox,
  ConfigProvider,
  Flex,
  Form,
  Input,
  Spin,
  Typography,
} from 'antd'
import clsx from 'clsx'
import { useEffect, useState } from 'react'
import { Navigate, useLoaderData, useNavigate } from 'react-router'

import user from '@/api/panel/user'
import logoImg from '@/assets/images/logo.svg'
import AppFooter from '@/components/common/AppFooter'
import { usePx } from '@/design/scale'
import { useAsyncPending } from '@/hooks/useAsyncPending'
import { useThemeStore } from '@/stores'
import { message, notification } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'
import { forgetLogin, type readRememberedLogin, rememberLogin } from '@/utils/rememberLogin'

import styles from '@/styles/backdrop.module.css'

const loadEncrypt = () => import('@/utils/encrypt').catch(() => null)

const twoFAQuery = (username: string) => ({
  queryKey: ['user', 'isTwoFA', username],
  queryFn: (): Promise<boolean> => user.isTwoFA(username, { noAlert: true }),
  staleTime: 60_000,
  gcTime: 60_000,
})

export default function IndexView() {
  const navigate = useNavigate()
  const px = usePx()
  const name = useThemeStore((state) => state.name)
  const logo = useThemeStore((state) => state.logo)
  const [redirect] = useState(
    () => new URLSearchParams(window.location.search).get('redirect') || '/',
  )

  const [form] = Form.useForm()
  const saved = useLoaderData<typeof readRememberedLogin>()
  const [remember, setRemember] = useLocalStorageState('isRemember', {
    defaultValue: false,
    listenStorageChange: true,
  })
  // 已输入完的用户名，据此查询是否要两步验证
  const [account, setAccount] = useState(saved?.username ?? '')
  const [focusCode, setFocusCode] = useState(false)
  const [logining, run] = useAsyncPending()

  const { data: isLogin } = useQuery({
    queryKey: ['user', 'isLogin'],
    queryFn: () => user.isLogin(),
  })
  const { data: needTwoFA } = useQuery({ ...twoFAQuery(account), enabled: !!account })
  const {
    data: captcha,
    isFetching: captchaLoading,
    refetch: refetchCaptcha,
  } = useQuery({ queryKey: ['user', 'captcha'], queryFn: () => user.captcha() })
  const { data: passkeyEnabled } = useQuery({
    queryKey: ['user', 'passkeyEnabled'],
    queryFn: () => user.passkeyEnabled(),
    enabled: isLogin === false && window.isSecureContext && browserSupportsWebAuthn(),
  })

  const handleSuccess = async () => {
    notification.success({ title: $gettext('Login successful!'), duration: 2.5 })
    await navigate(redirect, { replace: true })
  }

  const passkey = useMutation({
    mutationFn: async () => {
      const options = await user.passkeyBeginLogin()
      const assertion = await startAuthentication({ optionsJSON: options.publicKey })
      await user.passkeyFinishLogin(assertion)
      await handleSuccess()
    },
  })
  const { mutate: loginWithPasskey } = passkey

  // 启用了通行密钥时自动发起一次
  useEffect(() => {
    if (passkeyEnabled) loginWithPasskey()
  }, [passkeyEnabled, loginWithPasskey])

  const refreshCaptcha = async () => {
    await refetchCaptcha()
    form.setFieldValue('captcha_code', '')
  }

  const handleLogin = async () => {
    const { username, password, pass_code, captcha_code } = form.getFieldsValue(true)
    setAccount(username)
    // 查询失败时照常登录，由登录接口判断
    const required = await queryClient.fetchQuery(twoFAQuery(username)).catch(() => false)
    if (required && !pass_code) {
      setFocusCode(true)
      return
    }

    // 每次提交使用独立的登录密钥
    const [secret, encryption] = await Promise.all([user.key(), loadEncrypt()])
    const ciphertext = await encryption
      ?.encryptLogin(secret, { username, password, pass_code })
      .catch(() => null)
    if (!ciphertext) {
      message.error(
        $gettext('Failed to encrypt login credentials. Please refresh the page and try again.'),
      )
      return
    }

    try {
      await user.login({
        nonce: secret.nonce,
        ciphertext,
        captcha_id: captcha?.id ?? '',
        captcha_code: captcha_code.trim(),
      })
    } catch (error) {
      void refreshCaptcha()
      throw error
    }
    if (remember) {
      try {
        await rememberLogin({ username, password })
      } catch {
        await forgetLogin()
        message.warning($gettext('Signed in, but your browser could not save your login details.'))
      }
    }
    await handleSuccess()
  }

  if (isLogin) return <Navigate to={redirect} replace />

  return (
    <div
      className={clsx(
        // 上下两行等高，卡片始终居中
        'grid h-full cus-scroll-y grid-rows-[1fr_auto_1fr] justify-items-center gap-6 p-4',
        styles.backdrop,
      )}
    >
      <ConfigProvider theme={{ token: { controlHeightLG: px(48) } }}>
        <Card
          className="row-start-2 w-full max-w-110 shadow-md"
          classNames={{ body: 'p-6 md:p-10' }}
        >
          <Flex vertical align="center" gap="medium" className="mb-8">
            <img src={logo || logoImg} alt={name} className="size-20 object-contain" />
            <Typography.Title level={2} className="m-0 text-center">
              {name}
            </Typography.Title>
          </Flex>
          <Spin
            size="large"
            spinning={passkey.isPending}
            description={$gettext('Authenticating with passkey...')}
          >
            <Form
              form={form}
              size="large"
              onFocus={loadEncrypt}
              initialValues={{
                username: saved?.username ?? '',
                password: saved?.password ?? '',
                pass_code: '',
                captcha_code: '',
              }}
              onFinish={() => run(handleLogin)}
            >
              <Form.Item name="username" rules={[{ required: true }]}>
                <Input
                  autoFocus={!account}
                  autoComplete="username"
                  maxLength={32}
                  prefix={<UserOutlined />}
                  placeholder={$gettext('Username')}
                  onBlur={(e) => setAccount(e.target.value)}
                />
              </Form.Item>
              <Form.Item name="password" rules={[{ required: true }]}>
                <Input.Password
                  autoFocus={!!account}
                  autoComplete="current-password"
                  maxLength={32}
                  prefix={<LockOutlined />}
                  placeholder={$gettext('Password')}
                />
              </Form.Item>
              {needTwoFA && (
                <Form.Item name="pass_code" rules={[{ required: true }]}>
                  <Input
                    autoFocus={focusCode || (!!saved?.password && account === saved.username)}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    prefix={<MobileOutlined />}
                    placeholder={$gettext('2FA Code')}
                  />
                </Form.Item>
              )}
              {captcha?.required && (
                <CaptchaField
                  image={captcha.image}
                  loading={captchaLoading}
                  onRefresh={refreshCaptcha}
                />
              )}
              <Form.Item>
                <Checkbox
                  checked={remember}
                  disabled={logining}
                  onChange={(e) => {
                    setRemember(e.target.checked)
                    if (!e.target.checked) void forgetLogin()
                  }}
                >
                  {$gettext('Remember Me')}
                </Checkbox>
              </Form.Item>
              <Flex vertical gap="medium">
                <Button block type="primary" htmlType="submit" loading={logining}>
                  {$gettext('Login')}
                </Button>
                {passkeyEnabled && (
                  <Button block icon={<KeyOutlined />} onClick={() => loginWithPasskey()}>
                    {$gettext('Login with Passkey')}
                  </Button>
                )}
              </Flex>
            </Form>
          </Spin>
          {passkey.isError && (
            <Alert
              showIcon
              type="warning"
              className="mt-6"
              title={$gettext('Passkey login failed, please use username and password.')}
            />
          )}
        </Card>
      </ConfigProvider>
      <div className="row-start-3 self-end">
        <AppFooter />
      </div>
    </div>
  )
}

interface CaptchaFieldProps {
  /** base64 编码的 PNG */
  image: string
  loading: boolean
  onRefresh: () => void
}

function CaptchaField({ image, loading, onRefresh }: CaptchaFieldProps) {
  return (
    <Flex gap="small">
      <Form.Item
        name="captcha_code"
        className="flex-1"
        messageVariables={{ label: $gettext('Captcha Code') }}
        rules={[{ required: true, whitespace: true }]}
      >
        <Input
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          prefix={<SafetyOutlined />}
          placeholder={$gettext('Captcha Code')}
        />
      </Form.Item>
      <Spin size="small" spinning={loading}>
        <img
          src={`data:image/png;base64,${image}`}
          alt={$gettext('Captcha Code')}
          title={$gettext('Refresh')}
          className="h-12 cursor-pointer rounded-lg"
          onClick={onRefresh}
        />
      </Spin>
    </Flex>
  )
}
