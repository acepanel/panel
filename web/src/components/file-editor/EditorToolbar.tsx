import {
  ArrowRightOutlined,
  EllipsisOutlined,
  EnterOutlined,
  FolderOpenOutlined,
  PicRightOutlined,
  ReloadOutlined,
  SaveFilled,
  SaveOutlined,
  SearchOutlined,
  SettingOutlined,
  SwapOutlined,
  ZoomInOutlined,
  ZoomOutOutlined,
} from '@ant-design/icons'
import { useEventListener } from 'ahooks'
import { Button, Divider, Dropdown, Flex, InputNumber } from 'antd'
import { useState } from 'react'
import { useShallow } from 'zustand/react/shallow'

import AppButton from '@/components/system/AppButton'
import { useResponsive } from '@/hooks/useResponsive'
import { selectActiveEditorTab, selectUnsavedPaths, useEditorStore } from '@/stores'
import { confirmDiscard } from '@/utils/confirm'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'

import { loadTab, saveTab, saveTabs } from './editorOps'

const isMac = /Mac|iPod|iPhone|iPad/.test(navigator.userAgent)

interface EditorToolbarProps {
  /** 为 false 时停用快捷键 */
  active: boolean
  /** 执行编辑器内置命令 */
  onAction: (id: string) => void
  onSettings: () => void
  /** 手机上打开目录树 */
  onTree: () => void
}

export default function EditorToolbar({
  active,
  onAction,
  onSettings,
  onTree,
}: EditorToolbarProps) {
  const { isMobile } = useResponsive()
  const { opened, modified, hasUnsaved } = useEditorStore(
    useShallow((state) => {
      const tab = selectActiveEditorTab(state)
      return {
        opened: !!tab,
        modified: !!tab?.modified,
        hasUnsaved: state.tabs.some((item) => item.modified),
      }
    }),
  )
  const { fontSize, wordWrap, minimap } = useEditorStore((state) => state.settings)
  const { updateSettings } = useEditorStore.getState()
  // 快捷键不受按钮加载态限制，须自行防重
  const [saving, setSaving] = useState(false)
  const [savingAll, setSavingAll] = useState(false)

  const handleSave = async () => {
    if (saving) return
    const tab = selectActiveEditorTab(useEditorStore.getState())
    if (!tab) {
      message.warning($gettext('No file to save'))
      return
    }
    if (!tab.modified) {
      message.info($gettext('No changes to save'))
      return
    }
    setSaving(true)
    if (await saveTab(tab.path)) message.success($gettext('Saved successfully'))
    setSaving(false)
  }

  const handleSaveAll = async () => {
    if (savingAll) return
    const paths = selectUnsavedPaths(useEditorStore.getState())
    if (paths.length === 0) {
      message.info($gettext('No changes to save'))
      return
    }
    setSavingAll(true)
    const failed = await saveTabs(paths)
    setSavingAll(false)
    if (failed.length === 0) {
      message.success($gettext('All files saved successfully'))
    } else {
      message.warning(
        $gettext('Saved %{ success } files, %{ fail } failed', {
          success: paths.length - failed.length,
          fail: failed.length,
        }),
      )
    }
  }

  const handleRefresh = async () => {
    const tab = selectActiveEditorTab(useEditorStore.getState())
    if (!tab || tab.loading) return
    const content = $gettext(
      'This file has unsaved changes. Refreshing will discard them. Continue?',
    )
    if (tab.modified && (await confirmDiscard({ content })) !== 'discard') return
    if (await loadTab(tab.path)) message.success($gettext('Refreshed successfully'))
  }

  useEventListener(
    'keydown',
    (e) => {
      const key = e.key.toLowerCase()
      const mod = isMac ? e.metaKey : e.ctrlKey
      const refreshing = key === 'f5' || (mod && key === 'r')
      if (!refreshing && !(mod && key === 's')) return

      e.preventDefault()
      if (refreshing) void handleRefresh()
      else if (e.shiftKey) void handleSaveAll()
      else void handleSave()
    },
    { enable: active },
  )

  if (isMobile) {
    return (
      <Flex className="shrink-0 border-b border-border-default px-2 py-1">
        <Button
          type="text"
          icon={<FolderOpenOutlined />}
          title={$gettext('Files')}
          onClick={onTree}
        />
        <Button
          type={modified ? 'primary' : 'text'}
          className="ms-auto"
          icon={<SaveOutlined />}
          title={$gettext('Save')}
          disabled={!modified}
          loading={saving || savingAll}
          onClick={handleSave}
        />
        <Button
          type="text"
          icon={<SearchOutlined />}
          title={$gettext('Search')}
          disabled={!opened}
          onClick={() => onAction('actions.find')}
        />
        <Dropdown
          trigger={['click']}
          placement="bottomRight"
          menu={{
            items: [
              {
                key: 'saveAll',
                label: $gettext('Save All'),
                disabled: !hasUnsaved,
                onClick: handleSaveAll,
              },
              {
                key: 'refresh',
                label: $gettext('Refresh'),
                disabled: !opened,
                onClick: handleRefresh,
              },
              {
                key: 'replace',
                label: $gettext('Replace'),
                disabled: !opened,
                onClick: () => onAction('editor.action.startFindReplaceAction'),
              },
              {
                key: 'goto',
                label: $gettext('Go to'),
                disabled: !opened,
                onClick: () => onAction('editor.action.gotoLine'),
              },
              { type: 'divider' },
              { key: 'settings', label: $gettext('Settings'), onClick: onSettings },
            ],
          }}
        >
          <Button type="text" icon={<EllipsisOutlined />} title={$gettext('More')} />
        </Dropdown>
      </Flex>
    )
  }

  return (
    <Flex wrap align="center" className="shrink-0 gap-1 border-b border-border-default px-3 py-2">
      <Button
        size="small"
        type={modified ? 'primary' : 'default'}
        icon={<SaveOutlined />}
        title={$gettext('Save (Ctrl+S)')}
        disabled={!modified}
        loading={saving}
        onClick={handleSave}
      >
        {$gettext('Save')}
      </Button>
      <Button
        type="text"
        size="small"
        icon={<SaveFilled />}
        title={$gettext('Save All (Ctrl+Shift+S)')}
        disabled={!hasUnsaved}
        loading={savingAll}
        onClick={handleSaveAll}
      >
        {$gettext('Save All')}
      </Button>
      <AppButton
        type="text"
        size="small"
        icon={<ReloadOutlined />}
        title={$gettext('Refresh')}
        disabled={!opened}
        onClick={handleRefresh}
      >
        {$gettext('Refresh')}
      </AppButton>
      <Divider vertical className="mx-1" />
      <Button
        type="text"
        size="small"
        icon={<SearchOutlined />}
        title={$gettext('Search (Ctrl+F)')}
        disabled={!opened}
        onClick={() => onAction('actions.find')}
      >
        {$gettext('Search')}
      </Button>
      <Button
        type="text"
        size="small"
        icon={<SwapOutlined />}
        title={$gettext('Replace (Ctrl+H)')}
        disabled={!opened}
        onClick={() => onAction('editor.action.startFindReplaceAction')}
      >
        {$gettext('Replace')}
      </Button>
      <Button
        type="text"
        size="small"
        icon={<ArrowRightOutlined />}
        title={$gettext('Go to Line (Ctrl+G)')}
        disabled={!opened}
        onClick={() => onAction('editor.action.gotoLine')}
      >
        {$gettext('Go to')}
      </Button>
      <Divider vertical className="mx-1" />
      <InputNumber
        size="small"
        mode="spinner"
        className="w-24"
        min={10}
        max={24}
        controls={{ upIcon: <ZoomInOutlined />, downIcon: <ZoomOutOutlined /> }}
        value={fontSize}
        onChange={(value) => {
          if (value !== null) updateSettings({ fontSize: value })
        }}
      />
      <Button
        size="small"
        icon={<EnterOutlined />}
        title={$gettext('Toggle Word Wrap')}
        color={wordWrap === 'on' ? 'primary' : 'default'}
        variant={wordWrap === 'on' ? 'filled' : 'text'}
        onClick={() => updateSettings({ wordWrap: wordWrap === 'on' ? 'off' : 'on' })}
      />
      <Button
        size="small"
        icon={<PicRightOutlined />}
        title={$gettext('Toggle Minimap')}
        color={minimap ? 'primary' : 'default'}
        variant={minimap ? 'filled' : 'text'}
        onClick={() => updateSettings({ minimap: !minimap })}
      />
      <Button
        type="text"
        size="small"
        className="ms-auto"
        icon={<SettingOutlined />}
        title={$gettext('Settings')}
        onClick={onSettings}
      />
    </Flex>
  )
}
