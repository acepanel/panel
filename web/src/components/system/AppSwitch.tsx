import { useMutation } from '@tanstack/react-query'
import { Switch, type SwitchProps } from 'antd'
import clsx from 'clsx'

interface AppSwitchProps extends Omit<SwitchProps, 'onChange'> {
  onChange: (checked: boolean) => Promise<unknown>
}

/** 即点即生效的开关，onChange 返回的 Promise 结束前保持加载态 */
export default function AppSwitch({ loading, onChange, className, ...props }: AppSwitchProps) {
  const { mutate, isPending } = useMutation({
    mutationFn: (checked: boolean) => onChange(checked),
  })

  return (
    <Switch
      {...props}
      // 与同行文字居中对齐
      className={clsx('align-text-bottom', className)}
      loading={loading || isPending}
      onChange={(checked) => mutate(checked)}
    />
  )
}
