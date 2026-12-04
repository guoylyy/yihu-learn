// 今天学什么：继续学习 + 今日推荐。纯规则（决定推哪节），AI 最多只改写「为什么推它」那句话。改了补 test/today.test.js
//
// lessons：按课程顺序、章节顺序排好的 [{ id, title, courseId, courseTitle, category, sort, durationSec }]
// progress：Map<lessonId, { positionSec, durationSec, completedAt, lastPlayedAt }>
const UNKNOWN_MIN = 15 // 不知道时长的按 15 分钟算
const mins = (sec) => (sec > 0 ? Math.max(1, Math.round(sec / 60)) : null)
const len = (l) => (l.durationSec > 0 ? l.durationSec : UNKNOWN_MIN * 60)
const done = (progress, l) => !!progress.get(l.id)?.completedAt

/** 最近播放的那节（不论听没听完） */
export function lastPlayed(lessons, progress) {
  let best = null
  for (const l of lessons) {
    const p = progress.get(l.id)
    if (p && (!best || new Date(p.lastPlayedAt) > new Date(progress.get(best.id).lastPlayedAt))) best = l
  }
  return best
}

/**
 * 继续学习卡：上次那节没听完就是它；听完了就是同一课程的下一节未完成（kind: 'next'）。都没有返回 null
 */
export function pickContinue(lessons, progress) {
  const last = lastPlayed(lessons, progress)
  if (!last) return null
  if (!done(progress, last)) return { lesson: last, kind: 'resume' }
  const next = lessons.find(l => l.courseId === last.courseId && l.sort > last.sort && !done(progress, l))
  return next ? { lesson: next, kind: 'next' } : null
}

/**
 * 今日推荐 1 条（不和继续学习卡重复）：
 *   ① 同课程下一节未完成 ② 同分类未完成里最短的一节 ③ 其余未完成里最短的一节；一节都没听过时从第一门课第一节开始
 * 返回 { lesson, rule, reason } 或 null（全部学完）
 */
export function recommend(lessons, progress, excludeId = null) {
  const open = lessons.filter(l => !done(progress, l) && l.id !== excludeId)
  if (!open.length) return null
  const last = lastPlayed(lessons, progress)
  if (!last) {
    const first = open[0]
    return { lesson: first, rule: 'first', reason: `还没开始学，从《${first.courseTitle}》第一节开始` }
  }
  const anchor = excludeId ? lessons.find(l => l.id === excludeId) || last : last
  const sameCourse = open.filter(l => l.courseId === anchor.courseId)
  const next = sameCourse.find(l => l.sort > anchor.sort) || sameCourse[0]
  if (next) return { lesson: next, rule: 'next', reason: `《${next.courseTitle}》的下一节，接着「${anchor.title}」往下学` }
  const shortest = (arr) => arr.reduce((a, b) => (len(b) < len(a) ? b : a))
  const sameCat = open.filter(l => l.category === anchor.category)
  if (sameCat.length) {
    const s = shortest(sameCat)
    return { lesson: s, rule: 'category', reason: `同属「${s.category}」，这节最短${mins(s.durationSec) ? `（${mins(s.durationSec)} 分钟）` : ''}，今天好完成` }
  }
  const s = shortest(open)
  return { lesson: s, rule: 'shortest', reason: `还没学的课里最短的一节${mins(s.durationSec) ? `（${mins(s.durationSec)} 分钟）` : ''}，换换口味` }
}

/** 周计划要排的队：继续学习的那节 → 推荐顺序（同课程往下 → 其余按课程顺序） */
export function planQueue(lessons, progress) {
  const cont = pickContinue(lessons, progress)
  const open = lessons.filter(l => !done(progress, l))
  if (!cont) return open
  const first = cont.lesson
  const same = open.filter(l => l.courseId === first.courseId && l.sort >= first.sort)
  const rest = open.filter(l => !same.includes(l))
  return [...same, ...rest]
}

/**
 * 按「每天平均」排 7 天：每天 1–2 节，第二节放得下（不超过当天份额）才排。不调模型时就用它
 * @returns [{ date, minutes, items: [{ lessonId, title, courseTitle, minutes }] }]
 */
export function evenPlan(queue, weeklyMinutes, dates) {
  const daily = Math.max(5, Math.round((Number(weeklyMinutes) || 0) / dates.length))
  const q = [...queue]
  return dates.map(date => {
    const items = []
    let used = 0
    while (q.length && items.length < 2) {
      const l = q[0], m = Math.max(1, Math.round(len(l) / 60))
      if (items.length && used + m > daily) break
      q.shift(); items.push({ lessonId: l.id, title: l.title, courseTitle: l.courseTitle, minutes: m }); used += m
    }
    return { date, minutes: used, items }
  })
}
