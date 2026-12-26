import { $gettext } from '@/utils/gettext'
import { toOptions } from '@/utils/options'
import type { TuneField, TuneGroup } from '@/utils/tune'

// frps 与 frpc 相同的配置项

export const getBoolOptions = () => [
  { label: $gettext('Enabled'), value: 'true' },
  { label: $gettext('Disabled'), value: 'false' },
]

export const getAuthGroup = (): TuneGroup => ({
  name: 'auth',
  tab: $gettext('Authentication'),
  tip: $gettext('The token must be identical on frps and frpc, otherwise login will fail.'),
  tipType: 'warning',
  fields: [
    {
      key: 'auth_method',
      label: $gettext('Method (auth.method)'),
      type: 'select',
      options: toOptions(['token', 'oidc']),
    },
    {
      key: 'auth_token',
      label: $gettext('Token (auth.token)'),
      type: 'text',
      placeholder: $gettext('Leave empty for no authentication'),
      password: true,
    },
  ],
})

export const getLogGroup = (service: string): TuneGroup => ({
  name: 'log',
  tab: $gettext('Logs'),
  fields: [
    {
      key: 'log_to',
      label: $gettext('Output (log.to)'),
      type: 'text',
      placeholder: `./${service}.log`,
    },
    {
      key: 'log_level',
      label: $gettext('Level (log.level)'),
      type: 'select',
      options: toOptions(['trace', 'debug', 'info', 'warn', 'error']),
    },
    {
      key: 'log_max_days',
      label: $gettext('Max Days (log.maxDays)'),
      type: 'text',
      placeholder: '3',
    },
    {
      key: 'log_disable_print_color',
      label: $gettext('Disable Colors (log.disablePrintColor)'),
      type: 'select',
      options: getBoolOptions(),
    },
  ],
})

export const getWebServerFields = (port: string): TuneField[] => [
  {
    key: 'web_server_addr',
    label: $gettext('Listen Address (webServer.addr)'),
    type: 'text',
    placeholder: '127.0.0.1',
  },
  {
    key: 'web_server_port',
    label: $gettext('Listen Port (webServer.port)'),
    type: 'text',
    placeholder: port,
  },
  {
    key: 'web_server_user',
    label: $gettext('Username (webServer.user)'),
    type: 'text',
    placeholder: 'admin',
  },
  {
    key: 'web_server_password',
    label: $gettext('Password (webServer.password)'),
    type: 'text',
    password: true,
  },
  {
    key: 'web_server_pprof_enable',
    label: $gettext('Enable pprof (webServer.pprofEnable)'),
    type: 'select',
    options: getBoolOptions(),
  },
]
