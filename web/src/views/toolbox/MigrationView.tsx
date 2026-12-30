import { useQuery } from '@tanstack/react-query'
import { useLocalStorageState } from 'ahooks'
import { Flex, Steps } from 'antd'

import migration, {
  type MigrationConnection,
  type MigrationRequest,
} from '@/api/panel/toolbox-migration'
import LoadState from '@/components/system/LoadState'
import { useDraft } from '@/hooks/useDraft'
import { useResponsive } from '@/hooks/useResponsive'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

import ConnectStep from './migration/ConnectStep'
import ProgressStep from './migration/ProgressStep'
import { movableKeys, type Plan } from './migration/resources'
import ResourceStep from './migration/ResourceStep'
import { emptyStatus, setStatus, statusKey, type MigrationState } from './migration/status'

const defaultConnection: MigrationConnection = {
  source_panel: 'acepanel',
  url: '',
  token_id: 1,
  token: '',
  api_key: '',
  skip_verify: false,
}

const defaultOptions = { skip_blocked: false, stop_source: false }

export default function MigrationView() {
  const { isMobile } = useResponsive()
  // 切换标签、返回上一步后仍在
  const { draft: connection = defaultConnection, setDraft: setConnection } =
    useDraft<MigrationConnection>(['toolbox-migration', 'connection'], null)
  const {
    draft: plan,
    setDraft: setPlan,
    getDraft: getPlan,
  } = useDraft<Plan>(['toolbox-migration', 'plan'], null)
  // 最近一次提交的内容，重试时沿用目标目录和运行用户
  const [request, setRequest] = useLocalStorageState<MigrationRequest>('migration-request')
  // 迁移在后台执行，进入页面时恢复，之后由 WebSocket 更新
  const {
    data: status,
    error,
    refetch,
  } = useQuery<MigrationState>({
    queryKey: statusKey,
    queryFn: () => muteAlert(() => migration.status()),
    staleTime: Infinity,
  })

  if (!status) return <LoadState error={error} onRetry={refetch} />

  const running = status.step === 'running'
  const done = status.step === 'done'

  const handlePlanChange = (patch: Partial<Plan>) => {
    // 刷新资源期间可能已返回上一步
    const current = getPlan()
    if (current) setPlan({ ...current, ...patch })
  }

  const handleStart = async (next: MigrationRequest) => {
    await migration.start(next)
    setRequest(next)
    setPlan(undefined)
    setStatus(emptyStatus('running'))
  }

  const handleRetry = (keys: string[]) =>
    handleStart({
      ...(request ?? defaultOptions),
      items: keys.map((key) => request?.items.find((item) => item.key === key) ?? { key }),
    })

  const handleReset = async () => {
    await migration.reset()
    setStatus(emptyStatus('idle'))
  }

  const renderStep = () => {
    if (running || done) {
      return <ProgressStep status={status} onRetry={handleRetry} onReset={handleReset} />
    }
    if (plan) {
      return (
        <ResourceStep
          plan={plan}
          onPlanChange={handlePlanChange}
          onBack={() => setPlan(undefined)}
          onStart={handleStart}
        />
      )
    }
    return (
      <ConnectStep
        connection={connection}
        onConnectionChange={setConnection}
        onConnected={(source, items) =>
          setPlan({ source, items, selected: movableKeys(items), targets: {}, ...defaultOptions })
        }
      />
    )
  }

  return (
    <Flex vertical gap="large">
      <Steps
        size="small"
        responsive={false}
        titlePlacement={isMobile ? 'vertical' : 'horizontal'}
        current={done ? 3 : running ? 2 : plan ? 1 : 0}
        status={done ? 'finish' : 'process'}
        items={[
          { title: $gettext('Connect') },
          { title: $gettext('Select resources') },
          { title: $gettext('Migrating') },
          { title: $gettext('Done') },
        ]}
      />
      <div>{renderStep()}</div>
    </Flex>
  )
}
