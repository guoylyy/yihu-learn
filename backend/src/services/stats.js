// 学习记录：DailyStat 按天累加（日期按设置的时区）
import { prisma, OWNER } from '../lib/prisma.js'
import { dayInTz, addDays, weekStart } from '../lib/dates.js'
import { streak, sumRange, minutes, weekBars } from '../lib/stats.js'
import * as settings from './settings.js'

export async function today() {
  return dayInTz(new Date(), await settings.timezone())
}

/** 给今天加数：bump({ seconds: 10 }) / bump({ lessonsCompleted: 1 }) */
export async function bump(inc, day) {
  const date = day || await today()
  const data = Object.fromEntries(Object.entries(inc).filter(([, v]) => v))
  if (!Object.keys(data).length) return
  await prisma.dailyStat.upsert({
    where: { userId_date: { userId: OWNER, date } },
    create: { userId: OWNER, date, ...data },
    update: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, { increment: v }]))
  })
}

/** 指标：今天 / 本周 / 连续天数 / 累计 */
export async function summary() {
  const t = await today()
  const ws = weekStart(t)
  const days = await prisma.dailyStat.findMany({ where: { userId: OWNER, date: { gte: addDays(t, -400) } } })
  const all = await prisma.dailyStat.aggregate({ where: { userId: OWNER }, _sum: { seconds: true } })
  const td = sumRange(days, t, t), wk = sumRange(days, ws, addDays(ws, 6))
  const [completed, outputs, notes] = await Promise.all([
    prisma.progress.count({ where: { userId: OWNER, completedAt: { not: null } } }),
    prisma.output.count({ where: { userId: OWNER } }),
    prisma.note.count({ where: { userId: OWNER } })
  ])
  return {
    today: t, weekStart: ws,
    todayMinutes: minutes(td.seconds),
    weekMinutes: minutes(wk.seconds),
    weekCompleted: wk.lessonsCompleted,
    streak: streak(days, t),
    completedLessons: completed,
    outputs, notes,
    totalMinutes: minutes(all._sum.seconds),
    week: weekBars(days, ws, t)
  }
}
