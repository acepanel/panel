import { $gettext } from '@/utils/gettext'

export const backupListKey = ['backup', 'list']
export const storageListKey = ['backup-storage', 'list']

export const localOnlyTip = () =>
  $gettext(
    'Only local backups are displayed here. Remote backups are stored in the corresponding backup storage.',
  )
