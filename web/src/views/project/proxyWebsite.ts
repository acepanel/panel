import website from '@/api/panel/website'
import { $gettext } from '@/utils/gettext'
import { queryClient } from '@/utils/query'
import { notifyWebsiteCreated } from '@/utils/website'

export interface ProxyWebsiteForm {
  domains: string[]
  port: number | null
}

/** 创建绑定到项目的反向代理网站，失败返回 false */
export async function createProxyWebsite(
  project: { id: number; name: string },
  name: string,
  { domains, port }: ProxyWebsiteForm,
) {
  try {
    const { warnings } = await website.create({
      type: 'proxy',
      name,
      domains: domains.filter((domain) => domain.trim() !== ''),
      listens: ['80'],
      proxy: `http://127.0.0.1:${port}`,
      remark: $gettext('Auto-created for project: %{ name }', { name: project.name }),
      project_id: project.id,
    })
    notifyWebsiteCreated(name, warnings)
  } catch {
    return false
  }
  void queryClient.invalidateQueries({ queryKey: ['website'] })
  return true
}
