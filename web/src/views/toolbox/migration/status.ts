import type { MigrationResult, MigrationStep } from '@/api/panel/toolbox-migration'
import { queryClient } from '@/utils/query'

export interface MigrationState {
  step: MigrationStep
  results: MigrationResult[] | null
  logs: string[] | null
  started_at: string | null
  ended_at: string | null
}

export const statusKey = ['toolbox-migration', 'status']

export const setStatus = (status: MigrationState) => queryClient.setQueryData(statusKey, status)

export const emptyStatus = (step: MigrationStep): MigrationState => ({
  step,
  results: null,
  logs: null,
  started_at: null,
  ended_at: null,
})
