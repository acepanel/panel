import { useId } from 'react'

const icons = import.meta.glob<string>('@/assets/icons/**/*.svg', {
  eager: true,
  query: '?raw',
  import: 'default',
})

interface Props {
  type: 'app' | 'environment'
  name: string
  size?: number
  className?: string
}

export default function LocalIcon({ type, name, size, className = '' }: Props) {
  const id = useId()
  const dir = `/src/assets/icons/${type}`
  const svg = icons[`${dir}/${name}.svg`] ?? icons[`${dir}/${type}.svg`]!
  // 引用隐藏标签页里的同名渐变会失效，各实例 id 须唯一
  const html = svg.replace(/\bid="|url\(#|href="#/g, `$&${id}`)

  return (
    <span
      aria-hidden
      className={`anticon [&>svg]:size-[1em] ${className}`}
      style={{ fontSize: size && `${size / 16}rem` }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  )
}
