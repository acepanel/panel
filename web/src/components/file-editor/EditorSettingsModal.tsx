import { Form, InputNumber, Select, Switch, Typography } from 'antd'

import AppModal from '@/components/system/AppModal'
import { useResponsive } from '@/hooks/useResponsive'
import { useEditorStore } from '@/stores'
import { $gettext } from '@/utils/gettext'

interface EditorSettingsModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export default function EditorSettingsModal({ open, onOpenChange }: EditorSettingsModalProps) {
  return (
    <AppModal open={open} onOpenChange={onOpenChange} size="sm" title={$gettext('Editor Settings')}>
      <SettingsForm />
    </AppModal>
  )
}

const grid = 'grid grid-cols-2 gap-x-6'

/** 即改即存 */
function SettingsForm() {
  const { settings, updateSettings } = useEditorStore.getState()
  const { isMobile } = useResponsive()

  return (
    <Form layout="vertical" initialValues={settings} onValuesChange={updateSettings}>
      <Typography.Title level={5}>{$gettext('Basic')}</Typography.Title>
      <div className={grid}>
        <Form.Item name="tabSize" label={$gettext('Tab Size')} normalize={(value) => value ?? 4}>
          <InputNumber className="w-full" min={1} max={8} />
        </Form.Item>
        <Form.Item name="fontSize" label={$gettext('Font Size')} normalize={(value) => value ?? 14}>
          <InputNumber className="w-full" min={10} max={24} />
        </Form.Item>
        {/* 手机上固定自动换行、不显示小地图 */}
        <Form.Item
          name="wordWrap"
          label={$gettext('Word Wrap')}
          className="col-span-2"
          hidden={isMobile}
        >
          <Select
            options={[
              { label: $gettext('Off'), value: 'off' },
              { label: $gettext('On'), value: 'on' },
              { label: $gettext('Word Wrap Column'), value: 'wordWrapColumn' },
              { label: $gettext('Bounded'), value: 'bounded' },
            ]}
          />
        </Form.Item>
        <Form.Item name="insertSpaces" label={$gettext('Use Spaces')}>
          <Switch />
        </Form.Item>
        <Form.Item name="minimap" label={$gettext('Show Minimap')} hidden={isMobile}>
          <Switch />
        </Form.Item>
      </div>

      <Typography.Title level={5}>{$gettext('Display')}</Typography.Title>
      <div className={grid}>
        <Form.Item name="lineNumbers" label={$gettext('Line Numbers')}>
          <Select
            options={[
              { label: $gettext('On'), value: 'on' },
              { label: $gettext('Off'), value: 'off' },
              { label: $gettext('Relative'), value: 'relative' },
              { label: $gettext('Interval'), value: 'interval' },
            ]}
          />
        </Form.Item>
        <Form.Item name="renderWhitespace" label={$gettext('Render Whitespace')}>
          <Select
            options={[
              { label: $gettext('None'), value: 'none' },
              { label: $gettext('Boundary'), value: 'boundary' },
              { label: $gettext('Selection'), value: 'selection' },
              { label: $gettext('Trailing'), value: 'trailing' },
              { label: $gettext('All'), value: 'all' },
            ]}
          />
        </Form.Item>
        <Form.Item name="bracketPairColorization" label={$gettext('Bracket Colorization')}>
          <Switch />
        </Form.Item>
        <Form.Item name="guides" label={$gettext('Indent Guides')}>
          <Switch />
        </Form.Item>
        <Form.Item name="folding" label={$gettext('Code Folding')}>
          <Switch />
        </Form.Item>
      </div>

      <Typography.Title level={5}>{$gettext('Cursor')}</Typography.Title>
      <div className={grid}>
        <Form.Item name="cursorStyle" label={$gettext('Cursor Style')}>
          <Select
            options={[
              { label: $gettext('Line'), value: 'line' },
              { label: $gettext('Block'), value: 'block' },
              { label: $gettext('Underline'), value: 'underline' },
              { label: $gettext('Line Thin'), value: 'line-thin' },
              { label: $gettext('Block Outline'), value: 'block-outline' },
              { label: $gettext('Underline Thin'), value: 'underline-thin' },
            ]}
          />
        </Form.Item>
        <Form.Item name="cursorBlinking" label={$gettext('Cursor Blinking')}>
          <Select
            options={[
              { label: $gettext('Blink'), value: 'blink' },
              { label: $gettext('Smooth'), value: 'smooth' },
              { label: $gettext('Phase'), value: 'phase' },
              { label: $gettext('Expand'), value: 'expand' },
              { label: $gettext('Solid'), value: 'solid' },
            ]}
          />
        </Form.Item>
        <Form.Item name="smoothScrolling" label={$gettext('Smooth Scrolling')}>
          <Switch />
        </Form.Item>
      </div>

      <Typography.Title level={5}>{$gettext('Behavior')}</Typography.Title>
      <div className={grid}>
        <Form.Item name="mouseWheelZoom" label={$gettext('Mouse Wheel Zoom')}>
          <Switch />
        </Form.Item>
        <Form.Item name="formatOnPaste" label={$gettext('Format On Paste')}>
          <Switch />
        </Form.Item>
        <Form.Item name="formatOnType" label={$gettext('Format On Type')}>
          <Switch />
        </Form.Item>
      </div>
    </Form>
  )
}
