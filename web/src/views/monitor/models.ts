import { metricText } from './metrics'

export const defaultRule = () => ({
  name: metricText({ type: 'cpu' }),
  type: 'cpu',
  target: '',
  operator: 'gt',
  threshold: 90,
  duration: 3,
  silence: 30,
  channels: [] as number[],
  enabled: true,
})

export type RuleModel = ReturnType<typeof defaultRule>

export const fromRule = (rule: any): RuleModel => ({
  name: rule.name,
  type: rule.type,
  target: rule.target,
  operator: rule.operator,
  threshold: rule.threshold,
  duration: rule.duration,
  silence: rule.silence,
  channels: rule.channels ?? [],
  enabled: rule.enabled,
})

export const defaultChannel = () => ({
  name: '',
  type: 'smtp',
  config: {
    host: '',
    port: 465,
    encryption: 'ssl',
    username: '',
    password: '',
    from: '',
    from_name: 'AcePanel',
    to: [] as string[],
    skip_verify: false,
  },
  enabled: true,
})

export type ChannelModel = ReturnType<typeof defaultChannel>

export const fromChannel = ({ name, type, config, enabled }: any): ChannelModel => ({
  name,
  type,
  config: { ...defaultChannel().config, ...config },
  enabled,
})
