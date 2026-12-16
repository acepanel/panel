import themeSetting from '~/config/theme.json'

export function defaultSettings(): Theme.Setting {
  return { ...themeSetting, logo: '' }
}
