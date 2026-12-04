// 「今天」页：继续学习卡 + 三个数 + 今日推荐 1 条 + 本周进度 + 最近笔记 3 条；还有周计划
import { prisma, OWNER } from '../lib/prisma.js'
import { pickContinue, recommend, planQueue, evenPlan } from '../lib/recommend.js'
import { addDays } from '../lib/dates.js'
import { noteHead, DAILY_GOAL_MINUTES } from '../lib/stats.js'
import * as library from './library.js'
import * as stats from './stats.js'
import * as settings from './settings.js'
import * as notes from './notes.js'
import * as ai from './ai.js'

const brief = (l, p) => l && ({
  lessonId: l.id, title: l.title, courseId: l.courseId, courseTitle: l.courseTitle, mediaType: l.mediaType,
  positionSec: p?.completedAt ? 0 : p?.positionSec || 0, durationSec: p?.durationSec || l.durationSec
})

/** AI 只改写推荐理由；不配 / 失败就用规则那句 */
async function explain(rec) {
  return ai.withFallback(async (c) => {
    const text = await ai.chat(c, [
      { role: 'system', content: '你是学习教练。用一句不超过 30 字的中文说明为什么今天学这一节，只输出这句话。' },
      { role: 'user', content: `课程：${rec.lesson.courseTitle}；章节：${rec.lesson.title}；规则给的理由：${rec.reason}` }
    ], { timeoutMs: 6000 })
    const line = text.trim().split('\n')[0].slice(0, 60)
    if (!line) throw new Error('空理由')
    return line
  }, () => rec.reason)
}

export async function today() {
  const [lessons, pm, s, recent, weekly] = await Promise.all([
    library.allLessons(), library.progressMap(), stats.summary(), notes.list({ limit: 3 }), settings.get('weeklyMinutes')
  ])
  const cont = pickContinue(lessons, pm)
  const rec = recommend(lessons, pm, cont?.lesson.id ?? null)
  let recommendation = null
  if (rec) {
    const r = await explain(rec)
    recommendation = { ...brief(rec.lesson, pm.get(rec.lesson.id)), rule: rec.rule, reason: r.value, by: r.by }
  }
  return {
    today: s.today, // 学习日（按设置的时区）：页头日期用它，和本周进度里的「今天」对得上
    continue: cont ? { ...brief(cont.lesson, pm.get(cont.lesson.id)), kind: cont.kind } : null,
    stats: { todayMinutes: s.todayMinutes, streak: s.streak, weekCompleted: s.weekCompleted },
    recommend: recommendation,
    // 本周进度：周一到周日，每天满 30 分钟算达标；目标 = 设置里的「每周可投入」
    week: { days: s.week, minutes: s.weekMinutes, targetMinutes: Number(weekly) || 0, goalPerDay: DAILY_GOAL_MINUTES },
    // 最近笔记 3 条：一行一条 mm:ss · 课程 · 首 24 字，点了回那节的那个时间
    recentNotes: recent.map(n => ({ id: n.id, lessonId: n.lessonId, atSec: n.atSec, courseTitle: n.courseTitle, head: noteHead(n.body) })),
    empty: lessons.length === 0,
    allDone: lessons.length > 0 && !rec && !cont
  }
}

/** 本周计划：有就返回最近生成的那份 */
export async function currentPlan() {
  const t = await stats.today()
  const s = await stats.summary()
  const p = await prisma.plan.findFirst({ where: { userId: OWNER, weekStart: s.weekStart }, orderBy: { id: 'desc' } })
  return p ? { id: p.id, weekStart: p.weekStart, targetMinutes: p.targetMinutes, by: p.by, days: JSON.parse(p.itemsJson), today: t } : null
}

/** 生成本周（从今天起 7 天）计划：AI 可用时让它在规则排好的队列上调整，否则按每天平均分 */
export async function generatePlan() {
  const t = await stats.today()
  const { weekStart } = await stats.summary()
  const weekly = Number(await settings.get('weeklyMinutes')) || 210
  const [lessons, pm] = await Promise.all([library.allLessons(), library.progressMap()])
  const queue = planQueue(lessons, pm)
  const dates = Array.from({ length: 7 }, (_, i) => addDays(t, i))
  const even = () => evenPlan(queue, weekly, dates)
  const r = await ai.withFallback(async (c) => {
    const text = await ai.chat(c, [
      { role: 'system', content: '你是学习教练。把给定的章节排进 7 天，每天 1–2 节，总时长贴近每周目标，保持给定顺序。只输出 JSON：[{"date":"YYYY-MM-DD","lessonIds":[id,...]}]' },
      { role: 'user', content: JSON.stringify({ weeklyMinutes: weekly, dates, lessons: queue.slice(0, 20).map(l => ({ id: l.id, title: l.title, minutes: Math.round((l.durationSec || 900) / 60) })) }) }
    ])
    const arr = JSON.parse(/\[[\s\S]*\]/.exec(text)?.[0] || 'null')
    const byId = new Map(queue.map(l => [l.id, l]))
    if (!Array.isArray(arr) || arr.length !== 7) throw new Error('计划格式不对')
    return dates.map((date, i) => {
      const items = (arr[i]?.lessonIds || []).slice(0, 2).map(id => byId.get(Number(id))).filter(Boolean)
        .map(l => ({ lessonId: l.id, title: l.title, courseTitle: l.courseTitle, minutes: Math.max(1, Math.round((l.durationSec || 900) / 60)) }))
      return { date, minutes: items.reduce((x, y) => x + y.minutes, 0), items }
    })
  }, even)
  const p = await prisma.plan.create({ data: { userId: OWNER, weekStart, targetMinutes: weekly, itemsJson: JSON.stringify(r.value), by: r.by === 'ai' ? 'ai' : 'rule' } })
  return { id: p.id, weekStart, targetMinutes: weekly, by: p.by, days: r.value, today: t, notice: r.notice }
}
