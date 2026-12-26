import type { Terminal } from '@xterm/xterm'
import { Button, Flex } from 'antd'

interface TerminalKeysProps {
  getTerm: () => Terminal | undefined
}

const keys = [
  { label: 'Esc', data: '\x1b' },
  { label: 'Tab', data: '\t' },
  { label: 'Ctrl+C', data: '\x03' },
  { label: 'Ctrl+D', data: '\x04' },
]

const arrows = [
  { label: '←', code: 'D' },
  { label: '↑', code: 'A' },
  { label: '↓', code: 'B' },
  { label: '→', code: 'C' },
]

/** 触屏键盘上没有的按键，放在终端下方，非触屏设备不显示 */
export default function TerminalKeys({ getTerm }: TerminalKeysProps) {
  const send = (data: string) => getTerm()?.input(data, true)

  const sendArrow = (code: string) =>
    send(`\x1b${getTerm()?.modes.applicationCursorKeysMode ? 'O' : '['}${code}`)

  return (
    <Flex
      className="hidden shrink-0 gap-1 overflow-x-auto px-3 py-1.5 pointer-coarse:flex"
      // 不让终端失焦，软键盘保持弹出
      onPointerDown={(e) => e.preventDefault()}
    >
      {keys.map(({ label, data }) => (
        <Button key={label} onClick={() => send(data)}>
          {label}
        </Button>
      ))}
      {arrows.map(({ label, code }) => (
        <Button key={label} onClick={() => sendArrow(code)}>
          {label}
        </Button>
      ))}
    </Flex>
  )
}
