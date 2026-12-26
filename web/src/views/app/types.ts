export interface Channel {
  slug: string
  name: string
  version: string
  log: string
}

export interface App {
  name: string
  description: string
  categories: string[]
  slug: string
  channels: Channel[] | null
  installed: boolean
  installed_channel: string
  installed_version: string
  update_exist: boolean
  show: boolean
  status: string
  custom_supported: boolean
}

export interface Environment {
  type: string
  name: string
  description: string
  slug: string
  version: string
  installed_version: string
  installed: boolean
  has_update: boolean
  custom_supported: boolean
}

export interface Category {
  label: string
  value: string
}

export interface TemplateEnvironment {
  name: string
  description: string
  type: 'text' | 'url' | 'password' | 'number' | 'port' | 'select'
  options?: Record<string, string>
  default?: string | number | null
}

export interface Template {
  slug: string
  icon: string
  name: string
  description: string
  website: string
  categories: string[]
  compose: string
  environments: TemplateEnvironment[]
  local?: boolean
}
