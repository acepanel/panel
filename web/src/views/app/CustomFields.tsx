import { Form, Input, Typography } from 'antd'

import CommonEditor from '@/components/common/CommonEditor'
import LoadState from '@/components/system/LoadState'
import { $gettext } from '@/utils/gettext'

export interface CustomParams {
  pre_script: string
  args: string
}

interface CustomFieldsProps {
  /** 已保存的内容，读取完成前不能编辑 */
  data?: CustomParams
  error: Error | null
  onRetry: () => unknown
}

/** 自定义编译参数 */
export default function CustomFields({ data, error, onRetry }: CustomFieldsProps) {
  if (!data) return <LoadState error={error} onRetry={onRetry} />

  return (
    <>
      <Typography.Paragraph type="secondary">
        {$gettext(
          'Settings are saved persistently and applied automatically on every install and update (recompile), no need to re-enter after reinstalling.',
        )}
      </Typography.Paragraph>
      <Form.Item
        name="pre_script"
        initialValue={data.pre_script}
        label={$gettext('Pre-script')}
        extra={$gettext(
          'Runs before configure, can be used to download and prepare third-party module sources.',
        )}
      >
        {/* 按 Ctrl+S 不直接开始安装 */}
        <CommonEditor lang="shell" height="10rem" onSave={() => {}} />
      </Form.Item>
      <Form.Item
        name="args"
        initialValue={data.args}
        className="mb-0"
        label={$gettext('Compile Params')}
        extra={$gettext(
          'One param per line, appended to the end of configure. Lines starting with # are ignored.',
        )}
      >
        <Input.TextArea
          rows={4}
          className="font-mono"
          placeholder={'--with-xxx_module\n--add-module=/path/to/module'}
        />
      </Form.Item>
    </>
  )
}
