import { Button, Flex } from 'antd'
import clsx from 'clsx'
import type { CSSProperties } from 'react'
import { createPortal } from 'react-dom'

import logoImg from '@/assets/images/logo.svg'
import { useThemeStore } from '@/stores'
import { $gettext } from '@/utils/gettext'

import styles from './overlay.module.css'
import backdrop from '@/styles/backdrop.module.css'

export interface UpdateState {
  phase: 'updating' | 'success' | 'failed' | 'timeout'
  /** 当前步骤，与后端的 UpdateStep 一致，最后多一步 restart */
  step: string
  /** 步骤的说明，失败时为原因 */
  text: string
  /** 当前步骤的完成度，只有下载会更新 */
  percent: number
  /** 下载速度 */
  speed: string
}

// 各步骤在总进度中的占比，按执行顺序
const weights = {
  prepare: 2,
  backup: 12,
  download: 56,
  verify: 2,
  extract: 6,
  apply: 4,
  finish: 6,
  restart: 12,
}

const tones = {
  updating: undefined,
  success: 'var(--color-success-solid)',
  failed: 'var(--color-error-solid)',
  timeout: 'var(--color-warning-solid)',
}

function progressOf({ phase, step, percent }: UpdateState) {
  if (phase === 'success') return 100
  let total = 0
  for (const [key, weight] of Object.entries(weights)) {
    if (key === step) return total + (weight * percent) / 100
    total += weight
  }
  return 0
}

interface UpdateOverlayProps {
  state: UpdateState
  version: string
  onRetry: () => void
  onClose: () => void
  /** 超时后重新加载面板 */
  onReload: () => void
}

/** 更新期间盖住整个面板，此时面板不接受其它操作 */
export default function UpdateOverlay({
  state,
  version,
  onRetry,
  onClose,
  onReload,
}: UpdateOverlayProps) {
  const { name, logo } = useThemeStore()
  const { phase, text, speed } = state
  const progress = Math.floor(progressOf(state))
  const title = {
    updating: $gettext('Updating to v%{ v }', { v: version }),
    success: $gettext('Updated to v%{ v }', { v: version }),
    failed: $gettext('Update failed'),
    timeout: $gettext('Update timed out'),
  }[phase]

  const renderDetail = () => {
    if (phase === 'failed' || phase === 'timeout') {
      return (
        <Flex vertical align="center" gap="large">
          <div className="max-h-[25vh] cus-scroll-y text-center wrap-anywhere text-text-secondary">
            {text}
          </div>
          {phase === 'failed' ? (
            <Flex gap="small">
              <Button onClick={onClose}>{$gettext('Back')}</Button>
              <Button type="primary" onClick={onRetry}>
                {$gettext('Retry')}
              </Button>
            </Flex>
          ) : (
            <Button type="primary" onClick={onReload}>
              {$gettext('Refresh')}
            </Button>
          )}
        </Flex>
      )
    }
    return (
      <>
        <div
          role="progressbar"
          aria-valuenow={progress}
          className="h-1.5 overflow-hidden rounded-full bg-border-strong/50"
        >
          <div
            className="h-full rounded-full bg-brand transition-[width] duration-700 ease-out"
            style={{ width: `${progress}%` }}
          />
        </div>
        <Flex justify="space-between" gap="small" className="mt-3 text-text-secondary">
          <span className="truncate">{phase === 'updating' && text}</span>
          <span className="shrink-0 tabular-nums">
            {speed && phase === 'updating' && `${speed} · `}
            {progress}%
          </span>
        </Flex>
      </>
    )
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal
      aria-label={title}
      className={clsx(
        'fixed inset-0 z-1000 grid place-content-center justify-items-center bg-bg-base transition-opacity duration-300 starting:opacity-0',
        backdrop.backdrop,
      )}
    >
      <div className={styles.brand} style={{ '--tone': tones[phase] } as CSSProperties}>
        <div className={clsx(styles.mark, phase !== 'updating' && styles.still)}>
          <img src={logo || logoImg} alt={name} />
        </div>
        <div className="relative text-center font-semibold">
          {title}
          {/* 不占位，标志始终停在启动画面的位置 */}
          <div className="absolute top-full left-1/2 mt-8 w-[min(28rem,85vw)] -translate-x-1/2 text-base font-normal">
            {renderDetail()}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  )
}
