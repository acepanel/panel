import { DownloadOutlined, ReloadOutlined } from '@ant-design/icons'
import { useQuery } from '@tanstack/react-query'
import { Flex, Skeleton, Typography } from 'antd'
import { useState } from 'react'

import home from '@/api/panel/home'
import ws from '@/api/ws'
import logoImg from '@/assets/images/logo.svg'
import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import LoadError from '@/components/system/LoadError'
import PageContainer from '@/components/system/PageContainer'
import { useTabStore, useThemeStore } from '@/stores'
import { $gettext } from '@/utils/gettext'
import { http } from '@/utils/http'

import Changelog, { type Release } from './Changelog'
import UpdateOverlay, { type UpdateState } from './UpdateOverlay'

interface UpdateInfo {
  update: boolean
  current: string
  latest: string
  versions: Release[] | null
}

const initial: UpdateState = { phase: 'updating', step: '', text: '', percent: 0, speed: '' }

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

// 关闭更新页再整页跳转，避免刷新后仍停留在此页
const finish = () => {
  useTabStore.getState().removeTab('/update')
  window.location.href = '/'
}

export default function UpdateView() {
  const { logo } = useThemeStore()
  const [state, setState] = useState<UpdateState | null>(null)

  // 检查失败时在本页展示错误，不弹窗
  const { data, error, refetch } = useQuery<UpdateInfo>({
    queryKey: ['home', 'updateInfo'],
    queryFn: () => home.updateInfo(),
  })

  const patch = (next: Partial<UpdateState>) =>
    setState((prev) => ({ ...initial, ...prev, ...next }))

  // 重启期间请求会失败，静默轮询至新版本就绪
  const waitForRestart = async (version: string) => {
    patch({
      step: 'restart',
      text: $gettext('Panel is restarting, please wait...'),
      percent: 0,
      speed: '',
    })
    const deadline = Date.now() + 120000
    while (Date.now() < deadline) {
      await sleep(1000)
      const info = await http.get('/home/system_info', { noAlert: true }).catch(() => null)
      if (info?.panel_version !== version) continue
      patch({ phase: 'success' })
      await sleep(1500)
      return finish()
    }
    patch({
      phase: 'timeout',
      text: $gettext('Update may have failed, please check the panel logs and refresh manually.'),
    })
  }

  const startUpdate = async () => {
    setState(initial)

    let settled = false
    const settle = (reason?: string) => {
      if (settled) return
      settled = true
      if (reason === undefined) void waitForRestart(data!.latest)
      else patch({ phase: 'failed', text: reason })
    }

    try {
      const socket = await ws.panelUpdate()
      socket.onmessage = (event) => {
        const { status, step, msg, percent, speed } = JSON.parse(event.data)
        if (status === 'error') settle(msg)
        else if (status === 'success') settle()
        else if (step !== 'done') patch({ step, text: msg, percent, speed })
      }
      // 未报错时断开可能是面板已重启
      socket.onclose = () => settle()
      socket.onerror = () => settle($gettext('WebSocket connection failed'))
    } catch {
      settle($gettext('WebSocket connection failed'))
    }
  }

  const renderPage = () => {
    if (error) return <LoadError error={error} onRetry={refetch} />
    if (!data) return <Skeleton active avatar={{ size: 'large' }} paragraph={{ rows: 10 }} />
    const { update, current, latest, versions } = data
    return (
      <>
        <Flex wrap align="center" className="mb-6 gap-4 border-b border-border-default pb-6">
          <img src={logo || logoImg} alt="" className="size-12 object-contain" />
          <div className="min-w-48 flex-1">
            <Typography.Title level={4} className="m-0">
              {update
                ? $gettext('v%{ v } is available', { v: latest })
                : $gettext('Current version is the latest')}
            </Typography.Title>
            <span className="text-text-secondary">
              {$gettext('Current version: v%{ v }', { v: current })}
            </span>
          </div>
          {update ? (
            <ConfirmDialog
              placement="bottomRight"
              title={$gettext('Update Panel')}
              content={$gettext('Are you sure you want to update the panel?')}
              okText={$gettext('Update')}
              // 之后的进度由全屏画面显示
              onConfirm={async () => void startUpdate()}
            >
              <AppButton type="primary" icon={<DownloadOutlined />}>
                {$gettext('Update Now')}
              </AppButton>
            </ConfirmDialog>
          ) : (
            <AppButton icon={<ReloadOutlined />} onClick={() => refetch()}>
              {$gettext('Check Again')}
            </AppButton>
          )}
        </Flex>
        <Changelog releases={versions ?? []} current={current} latest={latest} />
      </>
    )
  }

  return (
    <PageContainer showFooter>
      {renderPage()}
      {state && (
        <UpdateOverlay
          state={state}
          version={data!.latest}
          onRetry={() => void startUpdate()}
          onClose={() => setState(null)}
          onReload={finish}
        />
      )}
    </PageContainer>
  )
}
