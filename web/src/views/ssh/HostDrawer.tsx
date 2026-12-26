import { DeleteOutlined, EditOutlined, PlusOutlined } from '@ant-design/icons'
import { Button, Drawer, Flex } from 'antd'
import { useState, type ReactNode } from 'react'

import ssh from '@/api/panel/ssh'
import AppButton from '@/components/system/AppButton'
import ConfirmDialog from '@/components/system/ConfirmDialog'
import { useResponsive } from '@/hooks/useResponsive'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'

import HostList, { LOCAL_HOST_ID, type Host } from './HostList'
import HostModal from './HostModal'

interface HostDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  hosts: Host[]
  /** 主机列表读取失败的提示 */
  loadError: ReactNode
  onSelect: (id: number) => void
  afterClose: () => void
}

export default function HostDrawer({
  open,
  onOpenChange,
  hosts,
  loadError,
  onSelect,
  afterClose,
}: HostDrawerProps) {
  const { isMobile } = useResponsive()
  const [modalOpen, setModalOpen] = useState(false)
  const [editing, setEditing] = useState<Host>()

  const openModal = (host?: Host) => {
    setEditing(host)
    setModalOpen(true)
  }

  const handleDelete = async (id: number) => {
    await ssh.delete(id)
    void queryClient.invalidateQueries({ queryKey: ['ssh', 'list'] })
    message.success($gettext('Deleted successfully'))
  }

  return (
    <>
      <Drawer
        title={$gettext('Manage Hosts')}
        size={isMobile ? '100%' : '25rem'}
        classNames={{ body: 'px-3 py-2' }}
        open={open}
        onClose={() => onOpenChange(false)}
        // 关闭后由 afterClose 聚焦终端
        focusable={{ focusTriggerAfterClose: false }}
        afterOpenChange={(visible) => !visible && afterClose()}
        extra={
          <Button type="primary" icon={<PlusOutlined />} onClick={() => openModal()}>
            {$gettext('Create Host')}
          </Button>
        }
      >
        <HostList
          hosts={hosts}
          onSelect={onSelect}
          actions={(host) =>
            host.id !== LOCAL_HOST_ID && (
              <Flex className="shrink-0" onClick={(e) => e.stopPropagation()}>
                <Button
                  type="text"
                  icon={<EditOutlined />}
                  title={$gettext('Edit')}
                  onClick={() => openModal(host)}
                />
                <ConfirmDialog
                  type="delete"
                  placement="topRight"
                  content={$gettext('Are you sure you want to delete %{ name }?', {
                    name: host.name,
                  })}
                  onConfirm={() => handleDelete(host.id)}
                >
                  <AppButton
                    type="text"
                    danger
                    icon={<DeleteOutlined />}
                    title={$gettext('Delete')}
                  />
                </ConfirmDialog>
              </Flex>
            )
          }
        />
        {loadError}
      </Drawer>
      <HostModal open={modalOpen} onOpenChange={setModalOpen} host={editing} />
    </>
  )
}
