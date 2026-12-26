import { Flex, Progress, Typography } from 'antd'

import { formatBytes } from '@/utils/file'

interface ImagePullProgressProps {
  name: string
  progress: Map<string, any>
  status: string
  percentage: number
}

export default function ImagePullProgress({
  name,
  progress,
  status,
  percentage,
}: ImagePullProgressProps) {
  return (
    <Flex vertical gap="small">
      <Flex wrap justify="space-between" className="gap-x-4">
        <Typography.Text strong className="wrap-anywhere">
          {name}
        </Typography.Text>
        <Typography.Text type="secondary">{status}</Typography.Text>
      </Flex>
      <Progress status="active" percent={percentage} />
      <div className="cus-scroll-y max-h-75 divide-y divide-border-default text-xs">
        {[...progress].map(([id, layer]) => (
          <Flex key={id} wrap justify="space-between" gap="small" className="py-2 pe-2">
            <span className="font-mono text-text-tertiary">{id.substring(0, 12)}</span>
            <span className="text-text-secondary tabular-nums">
              {layer.status}
              {layer.progressDetail?.total > 0 &&
                ` ${formatBytes(layer.progressDetail.current)} / ${formatBytes(layer.progressDetail.total)}`}
            </span>
          </Flex>
        ))}
      </div>
    </Flex>
  )
}
