import type { FormRule } from 'antd'

import { $gettext } from '@/utils/gettext'

const isFilled = (item: unknown): boolean =>
  typeof item === 'object' && item
    ? Object.values(item).some(isFilled)
    : !!String(item ?? '').trim()

/** 多值输入的必填规则，至少一项非空 */
export const requiredList = (message = $gettext('This field is required')): FormRule => ({
  required: true,
  validator: (_, items?: unknown[]) =>
    items?.some(isFilled) ? Promise.resolve() : Promise.reject(new Error(message)),
})
