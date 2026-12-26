import { getFileIcon } from '@/utils/file'

interface Props {
  name: string
  dir?: boolean
  className?: string
}

export default function FileIcon({ name, dir, className = '' }: Props) {
  const { icon: Icon, color } = getFileIcon(name, dir)
  return <Icon className={`${color} ${className}`} />
}
