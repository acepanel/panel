import type { FormRule } from 'antd'

import type { Pair } from '@/components/common/PairInput'
import { $gettext } from '@/utils/gettext'

/** 必填，也用于数字 */
export const required = (message = $gettext('This field is required')): FormRule => ({
  required: true,
  validator: async (_, value?: string | number | null) => {
    if (value == null || value === '') throw new Error(message)
  },
})

/** 失焦和提交时校验，输入期间不提示，空值交给 required */
export const format = <T = string>(
  valid: (value: T) => boolean,
  message = $gettext('Invalid'),
): FormRule => ({
  validateTrigger: 'onBlur',
  validator: async (_, value?: T) => {
    if (value && !valid(value)) throw new Error(message)
  },
})

export const isIP = (text: string) =>
  text.includes(':')
    ? URL.canParse(`http://[${text}]/`)
    : /^(\d{1,3}\.){3}\d{1,3}$/.test(text) && text.split('.').every((part) => Number(part) < 256)

/** 填了值的行必须填键 */
export const pairKeys = (label: string) =>
  format<Pair[]>(
    (pairs) => pairs.every(({ key, value }) => key || !value),
    `${label}: ${$gettext('This field is required')}`,
  )
