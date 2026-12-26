/** 只选一天时按小时返回，否则按日期 */
export const isHourly = (keys: string[]) => !keys[0]?.includes('-')

/** 今天的序列补齐了 24 小时，去掉还没到的时段，避免曲线掉到 0 */
export const elapsedOf = (series: any[]) =>
  series.slice(0, series.findLastIndex(({ requests }) => requests > 0) + 1)
