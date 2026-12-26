import { useQuery } from '@tanstack/react-query'
import { Button } from 'antd'
import { useState } from 'react'

import php from '@/api/panel/environment/php'
import AppModal from '@/components/system/AppModal'
import LoadState from '@/components/system/LoadState'
import { $gettext } from '@/utils/gettext'
import { muteAlert } from '@/utils/http'

interface PhpInfoButtonProps {
  slug: number
  /** 环境名加版本 */
  title: string
}

export default function PhpInfoButton({ slug, title }: PhpInfoButtonProps) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <Button onClick={() => setOpen(true)}>{$gettext('View PHPInfo')}</Button>
      <AppModal
        open={open}
        onOpenChange={setOpen}
        size="full"
        mask={{ closable: true }}
        title={`${$gettext('PHPInfo')} - ${title}`}
      >
        <PhpInfo slug={slug} />
      </AppModal>
    </>
  )
}

// 铺满宽度并折行，外链开新窗口，停用会跳到面板的页内锚点
const phpinfoPatch = `<base target="_blank"><style>
table, hr { width: 100%; }
td.e, td.v, th { overflow-wrap: anywhere; }
a[href^="#"] { pointer-events: none; }
@media (max-width: 767px) { td.e { width: 40%; } }
</style>`

function PhpInfo({ slug }: { slug: number }) {
  const { data, error, refetch } = useQuery({
    queryKey: ['php', 'phpinfo', slug],
    queryFn: () => muteAlert(() => php.phpinfo(slug)),
  })
  if (!data) return <LoadState error={error} onRetry={refetch} />

  return (
    // phpinfo 自带全局样式，须与面板隔离
    <iframe
      title="PHPInfo"
      srcDoc={data + phpinfoPatch}
      className="block h-[70vh] w-full scheme-light dark:scheme-dark"
    />
  )
}
