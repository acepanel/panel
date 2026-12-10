import themeSetting from '~/config/theme.json'

/** 初始化主题配置 */
export function defaultSettings(): Theme.Setting {
  return { ...themeSetting, logo: '' }
}
