import { Button, DatePicker, Flex, Popover, Typography } from 'antd'
import dayjs, { type Dayjs } from 'dayjs'
import { useState } from 'react'

import log from '@/api/panel/log'
import AppButton from '@/components/system/AppButton'
import { useResponsive } from '@/hooks/useResponsive'
import { message } from '@/utils/feedback'
import { $gettext } from '@/utils/gettext'

interface CleanPopoverProps {
  type: 'app' | 'db' | 'http'
  onCleaned: () => void
}

export default function CleanPopover({ type, onCleaned }: CleanPopoverProps) {
  const { isMobile } = useResponsive()
  const [open, setOpen] = useState(false)
  const [date, setDate] = useState<Dayjs | null>(null)

  const handleClean = async () => {
    await log.clean(type, date!.format('YYYY-MM-DD'))
    setOpen(false)
    setDate(null)
    message.success($gettext('Cleaned successfully'))
    onCleaned()
  }

  return (
    <Popover
      trigger="click"
      placement="bottomLeft"
      open={open}
      onOpenChange={setOpen}
      content={
        <Flex vertical gap="small">
          <DatePicker
            className="w-full"
            // 手机上不弹出软键盘
            inputReadOnly={isMobile}
            maxDate={dayjs()}
            value={date}
            onChange={setDate}
          />
          <Typography.Text type="secondary">
            {$gettext('Delete logs on and before the selected date')}
          </Typography.Text>
          <AppButton type="primary" danger block disabled={!date} onClick={handleClean}>
            {$gettext('Clean')}
          </AppButton>
        </Flex>
      }
    >
      <Button>{$gettext('Clean')}</Button>
    </Popover>
  )
}
