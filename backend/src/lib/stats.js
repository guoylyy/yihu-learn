// 学习指标的纯计算（输入是 DailyStat 行），改了补 test/stats.test.js
import { addDays } from './dates.js'

/** 这一天算「学过」：听满 1 分钟，或听完一节，或记了笔记 */
export const studied = (d) => !!d && ((d.seconds || 0) >= 60 || (d.lessonsCompleted || 0) > 0 || (d.notesCount || 0) > 0)

/**
 * 连续学习天数：从今天往前数；今天还没学不算断（从昨天开始数），昨天也没学就是 0
 * @param {Array<{date, seconds, lessonsCompleted, notesCount}>} days
 */
export function streak(days, today) {
  const byDate = new Map(days.map(d => [d.date, d]))
  let day = studied(byDate.get(today)) ? today : addDays(today, -1)
  let n = 0
  while (studied(byDate.get(day))) { n++; day = addDays(day, -1) }
  return n
}

/** 区间 [from, to] 内的合计 */
export function sumRange(days, from, to) {
  const r = { seconds: 0, lessonsCompleted: 0, notesCount: 0 }
  for (const d of days) {
    if (d.date < from || d.date > to) continue
    r.seconds += d.seconds || 0; r.lessonsCompleted += d.lessonsCompleted || 0; r.notesCount += d.notesCount || 0
  }
  return r
}

export const minutes = (sec) => Math.floor((sec || 0) / 60)

/** 听满 90% 算听完 */
export const COMPLETE_RATIO = 0.9
export function reachedEnd(positionSec, durationSec) {
  return durationSec > 0 && positionSec / durationSec >= COMPLETE_RATIO
}
