import { useFileStore, useTabStore } from '@/stores'
import { navigate } from '@/utils/router'

/** 本机某个端口上的网页地址，path 不含开头的斜杠 */
export const localUrl = ({ https, port }: { https: boolean; port: number }, path = '') =>
  `${https ? 'https' : 'http'}://${window.location.hostname}:${port}/${path}`

/** 打开页面，tab 为要直达的页内标签，须是该页 usePageTab 的键 */
export function openPage(path: string, tab?: string) {
  if (tab) useTabStore.getState().setView(path, tab)
  void navigate(path)
}

/** 在文件管理中打开目录，已有该目录且不在搜索的标签时切过去，否则新建 */
export function openInFiles(path: string) {
  const { tabs, switchTab, createTab } = useFileStore.getState()
  const opened = tabs.find((tab) => tab.path === path && !tab.keyword)
  if (opened) switchTab(opened.id)
  else createTab(path)
  void navigate('/file')
}
