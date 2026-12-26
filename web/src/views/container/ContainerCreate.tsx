import { useQuery } from '@tanstack/react-query'
import { Alert, Form, type FormProps, type GetRef } from 'antd'
import { useRef, useState } from 'react'

import container from '@/api/panel/container'
import PairInput from '@/components/common/PairInput'
import AppModal from '@/components/system/AppModal'
import LoadState from '@/components/system/LoadState'
import ModalFooter from '@/components/system/ModalFooter'
import { useAsyncPending } from '@/hooks/useAsyncPending'
import { confirmAction } from '@/utils/confirm'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'
import { notifyTaskSubmitted } from '@/utils/task'

import BasicFields from './create/BasicFields'
import {
  customizedGroups,
  defaultModel,
  fromInspect,
  groupsOf,
  toPayload,
  type ContainerModel,
} from './create/model'
import OptionGroups from './create/OptionGroups'
import PortFields from './create/PortFields'
import { pairKeys } from './create/rules'
import VolumeFields from './create/VolumeFields'
import ImagePullModal from './ImagePullModal'

interface ContainerCreateProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 传入时为编辑，提交后删除并重建该容器 */
  editId?: string
  /** 编辑时显示在标题里 */
  name?: string
  /** 编辑提交后调用，原容器已被替换 */
  onReplaced?: (id: string) => void
}

export default function ContainerCreate({
  open,
  onOpenChange,
  editId,
  name,
  onReplaced,
}: ContainerCreateProps) {
  const [pending, run] = useAsyncPending()
  const title = editId ? $gettext('Edit Container') : $gettext('Create Container')

  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={name ? `${title} - ${name}` : title}
      closable={!pending}
      keyboard={!pending}
    >
      <Content
        editId={editId}
        pending={pending}
        run={run}
        onReplaced={onReplaced}
        onClose={() => onOpenChange(false)}
      />
    </AppModal>
  )
}

interface ContentProps extends Pick<ContainerCreateProps, 'onReplaced'> {
  editId?: string
  pending: boolean
  run: ReturnType<typeof useAsyncPending>[1]
  onClose: () => void
}

function Content({ editId, onClose, ...props }: ContentProps) {
  const networks = useQuery({
    queryKey: ['container', 'networkList', 1, 1000],
    queryFn: () => muteAlert(() => container.networkList(1, 1000)),
  })
  const inspect = useQuery({
    queryKey: ['container', 'containerInspect', editId],
    queryFn: () => muteAlert(() => container.containerInspect(editId!)),
    enabled: !!editId,
  })
  const info = inspect.data
  if (!networks.data || (editId && !info)) {
    const failed = [networks, inspect].filter(({ error }) => error)
    return (
      <LoadState
        error={failed[0]?.error ?? null}
        onRetry={() => Promise.all(failed.map(({ refetch }) => refetch()))}
      />
    )
  }

  const names: string[] = (networks.data.items ?? []).map((item: any) => item.name)
  return (
    <CreateForm
      {...props}
      editId={editId}
      networks={names}
      initial={info ? fromInspect(info) : { ...defaultModel(), network: names[0] ?? '' }}
      onClose={onClose}
    />
  )
}

/** 提交失败后还在的容器：旧容器，或已按同名重建但没能启动的容器 */
async function findRemaining(id: string | undefined, name: string): Promise<string | undefined> {
  const { items } = await container.containerList(1, 10000)
  const remaining =
    items.find((item: any) => item.id === id) ??
    items.find((item: any) => item.name === name && item.state === 'created')
  return remaining?.id
}

const revealAlert = (alert: GetRef<typeof Alert> | null) =>
  alert?.nativeElement.scrollIntoView({ block: 'nearest' })

interface CreateFormProps extends ContentProps {
  networks: string[]
  initial: ContainerModel
}

type PullResult = 'success' | 'background' | 'cancel'

function CreateForm({
  editId,
  pending,
  run,
  networks,
  initial,
  onReplaced,
  onClose,
}: CreateFormProps) {
  const [form] = Form.useForm<ContainerModel>()
  const [groups, setGroups] = useState(() => (editId ? customizedGroups(initial) : []))
  // 要替换的容器，没有时为新建
  const [target, setTarget] = useState(editId)
  const [error, setError] = useState('')
  const [pullOpen, setPullOpen] = useState(false)
  const [image, setImage] = useState('')
  const settlePull = useRef<(result: PullResult) => void>(undefined)
  const removed = !!editId && target !== editId

  const pullImage = (name: string) => {
    setImage(name)
    setPullOpen(true)
    return new Promise<PullResult>((resolve) => {
      settlePull.current = resolve
    })
  }

  const handleSubmit = async () => {
    setError('')
    const config = toPayload(form.getFieldsValue(true))
    if (target) {
      const confirmed = await confirmAction({
        type: 'warning',
        title: $gettext('Confirm Update'),
        content: $gettext(
          'Updating will remove the current container and recreate it with the new configuration. Data not stored in mounted volumes will be lost. Continue?',
        ),
        okText: $gettext('Continue'),
      })
      if (!confirmed) return
    }

    const pulled = (await container.imageExist(config.image)) || (await pullImage(config.image))
    if (pulled === 'cancel') return
    const background = pulled === 'background'

    try {
      await muteAlert(() =>
        target
          ? container.containerUpdate(target, { ...config, background })
          : container.containerCreate({ ...config, background }),
      )
    } catch (e) {
      setError((e as Error).message)
      setTarget(await findRemaining(target, config.name))
      return
    } finally {
      if (target) onReplaced?.(target)
      void queryClient.invalidateQueries({ queryKey: ['container', 'containerList'] })
    }
    if (background) notifyTaskSubmitted()
    else {
      message.success(editId ? $gettext('Saved successfully') : $gettext('Created successfully'))
    }
    onClose()
  }

  const handleFailed: FormProps['onFinishFailed'] = ({ errorFields }) => {
    const { name } = errorFields[0]!
    const reveal = () => form.scrollToField(name, { focus: true, block: 'center' })
    const hidden = groupsOf(errorFields.map((field) => field.name[0])).filter(
      (group) => !groups.includes(group),
    )
    if (hidden.length === 0) return reveal()
    setGroups([...groups, ...hidden])
    // 等分组展开后再定位
    setTimeout(reveal, 400)
  }

  return (
    <>
      <Form
        form={form}
        layout="vertical"
        initialValues={initial}
        validateTrigger={['onChange', 'onBlur']}
        scrollToFirstError={false}
        onFinishFailed={handleFailed}
      >
        {error && (
          <Alert
            ref={revealAlert}
            showIcon
            type="error"
            className="mb-4 wrap-anywhere"
            title={error}
            description={
              removed &&
              $gettext(
                'The original container has been removed. Correct the settings and submit again to recreate it.',
              )
            }
          />
        )}
        <BasicFields networks={networks} autoFocus={!editId} />
        <PortFields />
        <VolumeFields />
        <Form.Item
          name="env"
          label={$gettext('Environment Variables')}
          rules={[pairKeys($gettext('Variable name'))]}
        >
          <PairInput
            keyPlaceholder={$gettext('Variable name')}
            valuePlaceholder={$gettext('Variable value')}
          />
        </Form.Item>
        <OptionGroups value={groups} onChange={setGroups} />
        <ModalFooter
          okText={target ? $gettext('Save') : $gettext('Create')}
          cancelDisabled={pending}
          onOk={() => run(handleSubmit)}
          onCancel={onClose}
        />
      </Form>
      <ImagePullModal
        open={pullOpen}
        onOpenChange={setPullOpen}
        image={image}
        onSuccess={() => settlePull.current?.('success')}
        onBackground={() => settlePull.current?.('background')}
        onCancel={() => settlePull.current?.('cancel')}
      />
    </>
  )
}
