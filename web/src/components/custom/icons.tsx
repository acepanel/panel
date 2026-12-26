import Icon from '@ant-design/icons'
import type { ComponentProps, ReactNode } from 'react'

type IconProps = Omit<ComponentProps<typeof Icon>, 'children' | 'component' | 'viewBox'>

const createIcon = (name: string, shape: ReactNode) =>
  function CustomIcon(props: IconProps) {
    return (
      <Icon aria-label={name} viewBox="64 64 896 896" {...props}>
        {shape}
      </Icon>
    )
  }

const file = (
  <path d="M854.6 288.6L639.4 73.4c-6-6-14.1-9.4-22.6-9.4H192c-17.7 0-32 14.3-32 32v832c0 17.7 14.3 32 32 32h640c17.7 0 32-14.3 32-32V311.3c0-8.5-3.4-16.7-9.4-22.7zM790.2 326H602V137.8L790.2 326zm1.8 562H232V136h302v216a42 42 0 0042 42h216v494z" />
)

export const FileCodeOutlined = createIcon(
  'file-code',
  <>
    {file}
    <path
      d="M432 520L324 628l108 108M592 520l108 108-108 108"
      fill="none"
      stroke="currentColor"
      strokeWidth="64"
    />
  </>,
)

export const FileVideoOutlined = createIcon(
  'file-video',
  <>
    {file}
    <path d="M400 482v292a12 12 0 0018.4 10.1l229.4-146a12 12 0 000-20.2l-229.4-146A12 12 0 00400 482z" />
  </>,
)

export const FileAudioOutlined = createIcon(
  'file-audio',
  <>
    {file}
    <path d="M464 716V492l160-36v212" fill="none" stroke="currentColor" strokeWidth="60" />
    <circle cx="424" cy="716" r="70" />
    <circle cx="584" cy="672" r="70" />
  </>,
)

export const CpuOutlined = createIcon(
  'cpu',
  <g fill="none" stroke="currentColor" strokeWidth="72">
    <rect x="228" y="228" width="568" height="568" rx="4" />
    <rect x="404" y="404" width="216" height="216" rx="4" />
    <path d="M388 228V64M636 228V64M388 960V796M636 960V796M228 388H64M228 636H64M960 388H796M960 636H796" />
  </g>,
)

export const MemoryOutlined = createIcon(
  'memory',
  <g fill="none" stroke="currentColor" strokeWidth="72">
    <rect x="100" y="260" width="824" height="432" rx="4" />
    <path d="M292 388v176M512 388v176M732 388v176M228 692v132M417 692v132M606 692v132M796 692v132" />
  </g>,
)
