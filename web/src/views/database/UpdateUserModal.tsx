import { useQuery } from '@tanstack/react-query'
import { Form, Input } from 'antd'

import database from '@/api/panel/database'
import PasswordInput from '@/components/common/PasswordInput'
import AppModal from '@/components/system/AppModal'
import LoadState from '@/components/system/LoadState'
import ModalFooter from '@/components/system/ModalFooter'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'
import { queryClient } from '@/utils/query'

import { PrivilegesField } from './AccountFields'
import { accountName } from './helpers'

interface UpdateUserModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** 列表行 */
  user?: any
}

export default function UpdateUserModal({ open, onOpenChange, user }: UpdateUserModalProps) {
  return (
    <AppModal
      open={open}
      onOpenChange={onOpenChange}
      size="sm"
      title={user && `${$gettext('Edit User')} - ${accountName(user)}`}
    >
      <Content id={user?.id} onClose={() => onOpenChange(false)} />
    </AppModal>
  )
}

function Content({ id, onClose }: { id: number; onClose: () => void }) {
  const { data, error, refetch } = useQuery({
    queryKey: ['database', 'userGet', id],
    queryFn: () => muteAlert(() => database.userGet(id)),
  })
  if (!data) return <LoadState error={error} onRetry={refetch} />

  return <UpdateForm user={data} onReload={refetch} onClose={onClose} />
}

interface UpdateFormProps {
  /** 读回的现状，提交时据此求授权的差 */
  user: any
  onReload: () => Promise<unknown>
  onClose: () => void
}

function UpdateForm({ user, onReload, onClose }: UpdateFormProps) {
  const [form] = Form.useForm<{ password: string; privileges: string[]; remark: string }>()
  const loaded: string[] = user.privileges

  const handleSubmit = async () => {
    const { password, privileges, remark } = form.getFieldsValue(true)
    try {
      await database.userUpdate(user.id, {
        password,
        grant: privileges.filter((name: string) => !loaded.includes(name)),
        revoke: loaded.filter((name) => !privileges.includes(name)),
        remark,
      })
    } catch (error) {
      // 部分步骤可能已生效，须重读作为求差基准，已填的内容保留
      await onReload()
      throw error
    } finally {
      void queryClient.invalidateQueries({ queryKey: ['database', 'userList'] })
      void queryClient.invalidateQueries({ queryKey: ['database', 'list'] })
    }
    message.success($gettext('Saved successfully'))
    onClose()
  }

  return (
    <Form
      form={form}
      layout="vertical"
      initialValues={{ password: '', privileges: loaded, remark: user.remark }}
    >
      <Form.Item name="password" label={$gettext('Password')}>
        <PasswordInput placeholder={$gettext('Leave empty to keep the current password')} />
      </Form.Item>
      <PrivilegesField server={user.server} />
      {user.others.length > 0 && (
        <Form.Item
          label={$gettext('Others')}
          extra={$gettext('Shown as reported by the database and not managed by the panel')}
        >
          <div className="cus-scroll-y max-h-50">
            {user.others.map((line: string, index: number) => (
              <div key={index}>{line}</div>
            ))}
          </div>
        </Form.Item>
      )}
      <Form.Item name="remark" label={$gettext('Remark')}>
        <Input.TextArea rows={2} />
      </Form.Item>
      <ModalFooter onOk={handleSubmit} onCancel={onClose} />
    </Form>
  )
}
