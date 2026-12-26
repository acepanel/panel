/** 值即显示文字的选项 */
export const toOptions = <T extends string>(values: readonly T[]) =>
  values.map((value) => ({ label: value, value }))
