import {
  AppstoreOutlined,
  ArrowLeftOutlined,
  ArrowRightOutlined,
  ArrowUpOutlined,
  EyeInvisibleOutlined,
  EyeOutlined,
  PlusOutlined,
  ReloadOutlined,
  UnorderedListOutlined,
} from '@ant-design/icons'
import { Button, Checkbox, Flex, Segmented, Space } from 'antd'

import PathBreadcrumb from '@/components/common/PathBreadcrumb'
import AppButton from '@/components/system/AppButton'
import SearchInput from '@/components/system/SearchInput'
import { useResponsive } from '@/hooks/useResponsive'
import { selectActiveTab, useFileStore } from '@/stores'
import { dirname } from '@/utils/file'
import { $gettext } from '@/utils/gettext'

import FavoritesButton from './FavoritesButton'
import { refreshFiles } from './fileOps'

/** 导航、路径与搜索，手机上分两行，少用的收进工具栏的菜单 */
export default function PathInput() {
  const { id: tabId, path, keyword, sub, history, historyCursor } = useFileStore(selectActiveTab)!
  const { updateTabPath, updateTab, historyBack, historyForward } = useFileStore.getState()
  const { isMobile } = useResponsive()

  return (
    <Flex wrap align="center" gap="small" className="mb-3">
      {/* 窄屏时搜索整体换行，不挤压路径 */}
      <Flex gap="small" className="min-w-80 flex-1">
        <Space.Compact>
          <Button
            icon={<ArrowLeftOutlined />}
            title={$gettext('Back')}
            disabled={historyCursor === 0}
            onClick={() => historyBack(tabId)}
          />
          {!isMobile && (
            <Button
              icon={<ArrowRightOutlined />}
              title={$gettext('Forward')}
              disabled={historyCursor === history.length - 1}
              onClick={() => historyForward(tabId)}
            />
          )}
          <Button
            icon={<ArrowUpOutlined />}
            title={$gettext('Up')}
            disabled={path === '/'}
            onClick={() => updateTabPath(tabId, dirname(path))}
          />
          <AppButton icon={<ReloadOutlined />} title={$gettext('Refresh')} onClick={refreshFiles} />
        </Space.Compact>
        <PathBreadcrumb value={path} onChange={(value) => updateTabPath(tabId, value)} />
        <FavoritesButton path={path} onSelect={(target) => updateTabPath(tabId, target)} />
      </Flex>
      <Flex align="center" gap="small" className="max-md:w-full">
        <div className="min-w-0 max-md:flex-1">
          <SearchInput
            // 换目录后搜索条件已清空
            key={path}
            defaultValue={keyword}
            onSearch={(value) => updateTab(tabId, { keyword: value })}
          />
        </div>
        <Checkbox
          className="whitespace-nowrap"
          checked={sub}
          onChange={(e) => updateTab(tabId, { sub: e.target.checked })}
        >
          {$gettext('Include subdirectories')}
        </Checkbox>
        {!isMobile && <DisplayOptions />}
      </Flex>
    </Flex>
  )
}

/** 隐藏文件、列表或网格，以及只有一个标签页时的新建标签页 */
function DisplayOptions() {
  const showHidden = useFileStore((state) => state.showHidden)
  const viewType = useFileStore((state) => state.viewType)
  const single = useFileStore(({ tabs }) => tabs.length === 1)
  const { toggleShowHidden, toggleViewType, createTab } = useFileStore.getState()

  return (
    <>
      <Button
        color={showHidden ? 'primary' : 'default'}
        variant="outlined"
        icon={showHidden ? <EyeOutlined /> : <EyeInvisibleOutlined />}
        title={showHidden ? $gettext('Hide hidden files') : $gettext('Show hidden files')}
        onClick={toggleShowHidden}
      />
      <Segmented
        value={viewType}
        onChange={() => {
          toggleViewType()
          // 焦点留在这里时方向键会切换视图
          ;(document.activeElement as HTMLElement).blur()
        }}
        options={[
          {
            value: 'list',
            icon: <UnorderedListOutlined />,
            title: $gettext('Switch to list view'),
          },
          {
            value: 'grid',
            icon: <AppstoreOutlined />,
            title: $gettext('Switch to grid view'),
          },
        ]}
      />
      {single && (
        <Button icon={<PlusOutlined />} title={$gettext('New Tab')} onClick={() => createTab()} />
      )}
    </>
  )
}
