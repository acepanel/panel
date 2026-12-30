import { http } from '@/utils/http'

export type MigrationPanel = 'acepanel' | 'baota' | 'onepanel'
type MigrationResourceType = 'website' | 'database' | 'database_user' | 'project'
export type MigrationStep = 'idle' | 'precheck' | 'select' | 'running' | 'done'
type MigrationStatus = 'pending' | 'running' | 'success' | 'partial' | 'failed' | 'skipped'
type MigrationStage = 'backup' | 'transfer' | 'import' | 'done'

export interface MigrationConnection {
  source_panel: MigrationPanel
  url: string
  token_id?: number
  token?: string
  api_key?: string
  skip_verify: boolean
}

export interface MigrationSource {
  panel: string
  version: string
}

export interface MigrationResource {
  key: string
  type: MigrationResourceType
  subtype: string
  name: string
  status: string
  size: number
  blockers: string[] | null
  warnings: string[] | null
  depends_on: string[] | null
  target_name: string
  target_path: string
}

interface MigrationSelection {
  key: string
  target_path?: string
  target_user?: string
}

export interface MigrationRequest {
  items: MigrationSelection[]
  skip_blocked: boolean
  stop_source: boolean
}

export interface MigrationResult {
  key: string
  type: MigrationResourceType | string
  name: string
  status: MigrationStatus
  stage: MigrationStage
  error: string
  warnings: string[] | null
  started_at: string | null
  ended_at: string | null
  duration: number
}

export default {
  status: (): any => http.get('/toolbox_migration/status'),
  precheck: (data: MigrationConnection): any => http.post('/toolbox_migration/precheck', data),
  items: (): any => http.get('/toolbox_migration/items'),
  start: (data: MigrationRequest): any => http.post('/toolbox_migration/start', data),
  reset: (): any => http.post('/toolbox_migration/reset'),
  logUrl: '/api/toolbox_migration/log',
}
