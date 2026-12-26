import { hashKey, type QueryKey } from '@tanstack/react-query'
import { Form } from 'antd'

import { useDraft } from './useDraft'

interface DraftFormOptions<Saved, Values, Payload> {
  /** 同 useDraft */
  queryKey: QueryKey
  /** 服务端内容 */
  saved: Saved
  /** 把服务端内容转为表单值，缺省不变 */
  decode?: (saved: Saved) => Values
  /** 把表单值转为提交内容，按提交内容判断哪些字段改过，缺省不变 */
  encode?: (values: Values) => Payload
}

export interface FormDraft<Values = any> {
  values: Values
  /** 改过的字段 */
  changed: string[]
}

/** 整页保存的表单，未保存的修改切换标签和页面后仍在 */
export function useDraftForm<
  Saved extends object,
  Values extends object = Saved,
  Payload extends object = Values,
>({
  queryKey,
  saved,
  decode = (saved) => saved as unknown as Values,
  encode = (values) => values as unknown as Payload,
}: DraftFormOptions<Saved, Values, Payload>) {
  const [form] = Form.useForm<Values>()
  const { draft, setDraft } = useDraft<FormDraft<Values>>(queryKey, saved)
  const original = decode(saved)

  const getValues = (): Values => form.getFieldsValue(true)

  /** 重新比较并返回改过的字段；保存后传入新的服务端内容，期间又改过的仍算未保存 */
  const sync = (nextSaved = saved) => {
    const values = getValues()
    const base = new Map(Object.entries(encode(decode(nextSaved))))
    const changed = Object.entries(encode(values))
      .filter(([key, value]) => hashKey([value]) !== hashKey([base.get(key)]))
      .map(([key]) => key)
    setDraft(changed.length > 0 ? { values, changed } : undefined, nextSaved)
    return changed
  }

  const reset = () => {
    form.setFieldsValue(original as Parameters<typeof form.setFieldsValue>[0])
    setDraft(undefined)
  }

  return {
    /** 传给 Form */
    formProps: {
      form,
      layout: 'vertical',
      initialValues: draft?.values ?? original,
      onValuesChange: () => void sync(),
    } as const,
    original,
    changed: draft?.changed ?? [],
    /** 当前的提交内容 */
    getPayload: () => encode(getValues()),
    getValues,
    sync,
    reset,
  }
}
