/** 单元格里的输入框，配合 variant="filled" 使用，文字与单元格对齐 */
export const inlineClasses = {
  root: 'group/inline -mx-2 w-[calc(100%+1rem)]',
  /** 平时像普通文字，悬停才露出浅底，出错时不用 */
  quiet: 'not-focus-within:border-transparent not-focus-within:not-hover:bg-transparent',
  input: 'text-ellipsis',
  icon: 'text-text-disabled opacity-0 group-hover/inline:opacity-100 pointer-coarse:opacity-100',
}
