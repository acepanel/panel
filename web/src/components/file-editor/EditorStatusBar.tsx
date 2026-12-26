import { Button, Dropdown, Typography } from 'antd'

import Popselect from '@/components/common/Popselect'
import { selectActiveEditorTab, useEditorStore } from '@/stores'
import { confirmDiscard } from '@/utils/confirm'
import { $gettext } from '@/utils/gettext'
import { toOptions } from '@/utils/options'

import { loadTab } from './editorOps'

const languages = toOptions([
  'plaintext',
  'javascript',
  'typescript',
  'html',
  'css',
  'scss',
  'less',
  'json',
  'xml',
  'yaml',
  'markdown',
  'python',
  'go',
  'java',
  'php',
  'ruby',
  'rust',
  'c',
  'cpp',
  'csharp',
  'shell',
  'sql',
  'nginx',
  'dockerfile',
])

const lineEndings = toOptions(['LF', 'CRLF'] as const)

const encodings = () => [
  { name: 'UTF-8', value: 'utf-8' },
  { name: 'UTF-8 BOM', value: 'utf-8-bom' },
  { name: 'UTF-16 LE', value: 'utf-16le' },
  { name: 'UTF-16 BE', value: 'utf-16be' },
  { name: 'GB18030', lang: $gettext('Simplified Chinese'), value: 'gb18030' },
  { name: 'GBK', lang: $gettext('Simplified Chinese'), value: 'gbk' },
  { name: 'Big5', lang: $gettext('Traditional Chinese'), value: 'big5' },
  { name: 'Shift_JIS', lang: $gettext('Japanese'), value: 'shift_jis' },
  { name: 'EUC-JP', lang: $gettext('Japanese'), value: 'euc-jp' },
  { name: 'ISO-2022-JP', lang: $gettext('Japanese'), value: 'iso-2022-jp' },
  { name: 'EUC-KR', lang: $gettext('Korean'), value: 'euc-kr' },
  { name: 'Windows-1252', lang: $gettext('Western European'), value: 'windows-1252' },
  { name: 'Windows-1251', lang: $gettext('Cyrillic'), value: 'windows-1251' },
]

// 窄屏两侧都放不下子菜单时平移进视口
const submenuPlacements = {
  rightTop: { points: ['tl', 'tr'], overflow: { adjustX: true, adjustY: true, shiftX: true } },
}

const formatIndent = (spaces: boolean, size: number) =>
  `${spaces ? $gettext('Spaces') : $gettext('Tabs')}: ${size}`

const indents = () =>
  [true, false].flatMap((spaces) =>
    [2, 4].map((size) => ({
      label: formatIndent(spaces, size),
      value: `${size}-${spaces ? 'spaces' : 'tabs'}`,
    })),
  )

export default function EditorStatusBar() {
  const tab = useEditorStore(selectActiveEditorTab)
  const { tabSize, insertSpaces } = useEditorStore((state) => state.settings)
  const { updateLineEnding, updateLanguage, updateEncoding, updateSettings } =
    useEditorStore.getState()

  const bar =
    'flex h-7 shrink-0 items-center overflow-x-auto border-t border-border-default px-3 text-xs whitespace-nowrap [scrollbar-width:none]'

  if (!tab) {
    return <div className={`${bar} text-text-tertiary`}>{$gettext('No file open')}</div>
  }

  const { path, encoding, modified } = tab

  const handleIndentChange = (value: string) => {
    const [size, type] = value.split('-')
    updateSettings({ tabSize: Number(size), insertSpaces: type === 'spaces' })
  }

  // 从磁盘重新解码，未保存的修改会丢失
  const handleReopen = async (next: string) => {
    const content = $gettext(
      'This file has unsaved changes. Reopening will discard them. Continue?',
    )
    if (modified && (await confirmDiscard({ content })) !== 'discard') return
    await loadTab(path, next)
  }

  const encodingMenu = (key: string, label: string, onSelect: (encoding: string) => void) => ({
    key,
    label,
    children: encodings().map(({ name, lang, value }) => ({
      key: `${key}:${value}`,
      label: lang ? `${name} (${lang})` : name,
      onClick: () => onSelect(value),
    })),
  })

  return (
    <div className={bar}>
      <Typography.Text className="me-auto max-w-100 min-w-24 text-xs" ellipsis={{ tooltip: path }}>
        {path}
      </Typography.Text>
      <Popselect
        options={lineEndings}
        value={tab.lineEnding}
        onChange={(value) => updateLineEnding(path, value)}
      >
        <Button type="text" size="small" className="text-xs" disabled={tab.loading}>
          {tab.lineEnding}
        </Button>
      </Popselect>
      <span className="px-2">
        {$gettext('Ln')} {tab.cursorLine}, {$gettext('Col')} {tab.cursorColumn}
      </span>
      <Popselect options={indents()} onChange={handleIndentChange}>
        <Button type="text" size="small" className="text-xs">
          {formatIndent(insertSpaces, tabSize)}
        </Button>
      </Popselect>
      <Popselect
        options={languages}
        value={tab.language}
        onChange={(value) => updateLanguage(path, value)}
      >
        <Button type="text" size="small" className="text-xs">
          {$gettext('Language')}: {tab.language}
        </Button>
      </Popselect>
      <Dropdown
        trigger={['click']}
        placement="topRight"
        // 点选过快时子菜单会在关闭后重新弹出
        destroyOnHidden
        menu={{
          builtinPlacements: submenuPlacements,
          items: [
            encodingMenu('reopen', $gettext('Reopen with Encoding'), handleReopen),
            encodingMenu('save', $gettext('Convert to Encoding'), (next) =>
              updateEncoding(path, next),
            ),
          ],
        }}
      >
        <Button type="text" size="small" className="text-xs" disabled={tab.loading}>
          {encodings().find(({ value }) => value === encoding)?.name ?? encoding.toUpperCase()}
        </Button>
      </Dropdown>
    </div>
  )
}
