import type { MenuProps } from 'antd'

import { isCompress, isImage } from '@/utils/file'
import { $gettext } from '@/utils/gettext'

import type { FileInfo } from './types'

export type ActionKey =
  | 'paste'
  | 'new-file'
  | 'new-folder'
  | 'upload'
  | 'open'
  | 'copy'
  | 'move'
  | 'permission'
  | 'compress'
  | 'download'
  | 'share'
  | 'copy-path'
  | 'rename'
  | 'terminal'
  | 'favorite'
  | 'protect'
  | 'properties'
  | 'delete'

type ItemAction = {
  key: ActionKey
  label: string
}

/** 假值被忽略 */
type ActionGroup = (ItemAction | false)[]

interface ItemMarks {
  favorite: boolean
  isProtected: boolean
  /** 防篡改是否运行，未运行时不能加保护 */
  protectable: boolean
}

// 与 ListView 打开文件的分支一一对应
const openLabel = ({ dir, name }: FileInfo) => {
  if (dir) return $gettext('Open')
  if (isImage(name)) return $gettext('Preview')
  if (isCompress(name)) return $gettext('Uncompress')
  return $gettext('Edit')
}

const pasteAction = (pasteable: boolean): ActionGroup[number] =>
  pasteable && { key: 'paste', label: $gettext('Paste') }

/** 单个文件的操作，依次为打开、编辑、压缩与权限、删除 */
export const getItemActions = (
  item: FileInfo,
  { favorite, isProtected, protectable }: ItemMarks,
  pasteable: boolean,
): ActionGroup[] => [
  [
    { key: 'open', label: openLabel(item) },
    !item.dir && { key: 'download', label: $gettext('Download') },
    !item.dir && { key: 'share', label: $gettext('Share') },
    item.dir && { key: 'terminal', label: $gettext('Terminal') },
    item.dir && {
      key: 'favorite',
      label: favorite ? $gettext('Remove from Favorites') : $gettext('Add to Favorites'),
    },
  ],
  [
    { key: 'copy', label: $gettext('Copy') },
    { key: 'move', label: $gettext('Move') },
    pasteAction(pasteable),
    { key: 'rename', label: $gettext('Rename') },
    { key: 'copy-path', label: $gettext('Copy Path') },
  ],
  [
    { key: 'compress', label: $gettext('Compress') },
    { key: 'permission', label: $gettext('Permission') },
    protectable && {
      key: 'protect',
      label: isProtected ? $gettext('Remove Protection') : $gettext('Add Protection'),
    },
    { key: 'properties', label: $gettext('Properties') },
  ],
  [{ key: 'delete', label: $gettext('Delete') }],
]

/** 多个选中项的操作 */
export const getBatchActions = (pasteable: boolean): ActionGroup[] => [
  [
    { key: 'copy', label: $gettext('Copy') },
    { key: 'move', label: $gettext('Move') },
    pasteAction(pasteable),
  ],
  [
    { key: 'compress', label: $gettext('Compress') },
    { key: 'permission', label: $gettext('Permission') },
  ],
  [{ key: 'delete', label: $gettext('Delete') }],
]

/** 列表空白处的操作 */
export const getBlankActions = (pasteable: boolean): ActionGroup[] => [
  [
    { key: 'new-file', label: $gettext('New File') },
    { key: 'new-folder', label: $gettext('New Folder') },
    { key: 'upload', label: $gettext('Upload') },
  ],
  [pasteAction(pasteable)],
]

const mod = /Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘' : 'Ctrl+'

// 与 ListView 的键盘处理一致
const shortcuts: Partial<Record<ActionKey, string>> = {
  open: 'Enter',
  copy: `${mod}C`,
  move: `${mod}X`,
  paste: `${mod}V`,
  rename: 'F2',
  delete: 'Delete',
}

const hasKeyboard = matchMedia('(hover: hover)').matches

/** 组间加分隔线，右侧标出快捷键 */
export const toMenuItems = (groups: ActionGroup[]): MenuProps['items'] =>
  groups
    .map((group) => group.filter((action) => action !== false))
    .filter((group) => group.length > 0)
    .flatMap((group, index) => [
      ...(index > 0 ? [{ type: 'divider' as const }] : []),
      ...group.map(({ key, label }) => ({
        key,
        label,
        danger: key === 'delete',
        extra: hasKeyboard ? shortcuts[key] : undefined,
      })),
    ])
