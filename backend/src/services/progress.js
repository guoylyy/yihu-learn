// 续播进度：播放器每 10 秒 / 暂停 / 离开页上报；听满 90% 或手动「听完了」写 completedAt
import { prisma, OWNER } from '../lib/prisma.js'
import { badRequest, notFound } from '../lib/http.js'
import { reachedEnd } from '../lib/stats.js'
import { bump } from './stats.js'

const MAX_DELTA = 120 // 一次上报最多记 2 分钟实际播放（10 秒一报，切后台回来补报也够了）

async function lessonOrThrow(lessonId) {
  const l = await prisma.lesson.findUnique({ where: { id: lessonId } })
  if (!l) throw notFound('这一节不存在')
  return l
}

/**
 * 上报进度（upsert）。deltaSec 是这次上报之前实际播放的秒数（不是位置差：拖进度不算学习时长）
 * @returns {{ positionSec, durationSec, completedAt, justCompleted }}
 */
export async function report({ lessonId, positionSec, durationSec, deltaSec }) {
  const pos = Math.floor(Number(positionSec))
  if (!Number.isFinite(pos) || pos < 0) throw badRequest('positionSec 不对')
  const lesson = await lessonOrThrow(lessonId)
  let dur = Math.floor(Number(durationSec) || 0)
  if (dur > 0 && Math.abs(dur - lesson.durationSec) > 1) await prisma.lesson.update({ where: { id: lessonId }, data: { durationSec: dur } })
  if (!dur) dur = lesson.durationSec
  const position = dur ? Math.min(pos, dur) : pos
  const key = { userId_lessonId: { userId: OWNER, lessonId } }
  const now = new Date()
  let row = await upsertOnce(() => prisma.progress.upsert({
    where: key,
    create: { userId: OWNER, lessonId, positionSec: position, durationSec: dur, lastPlayedAt: now },
    update: { positionSec: position, durationSec: dur, lastPlayedAt: now }
  }))
  // 完成只记一次：结尾处 pause 和 ended 两个上报几乎同时到，靠「completedAt 还是空才写」这一条件更新判谁是第一个
  const finish = !row.completedAt && reachedEnd(position, dur) && await claimCompletion(lessonId, now)
  if (finish) row = { ...row, completedAt: now }
  const delta = Math.max(0, Math.min(MAX_DELTA, Math.round(Number(deltaSec) || 0)))
  await bump({ seconds: delta, lessonsCompleted: finish ? 1 : 0 })
  return { positionSec: row.positionSec, durationSec: row.durationSec, completedAt: row.completedAt, justCompleted: finish }
}

/** 手动「听完了」：已经完成的不重复计数 */
export async function markDone(lessonId) {
  const lesson = await lessonOrThrow(lessonId)
  const key = { userId_lessonId: { userId: OWNER, lessonId } }
  const now = new Date()
  const dur = lesson.durationSec
  await upsertOnce(() => prisma.progress.upsert({
    where: key,
    create: { userId: OWNER, lessonId, positionSec: dur, durationSec: dur, lastPlayedAt: now },
    update: { lastPlayedAt: now }
  }))
  const first = await claimCompletion(lessonId, now)
  if (first) await bump({ lessonsCompleted: 1 })
  const row = await prisma.progress.findUnique({ where: key })
  return { completedAt: row.completedAt, justCompleted: first }
}

/** 把这一节标成完成；已经完成过返回 false（条件更新，并发时只有一个能成功） */
async function claimCompletion(lessonId, at) {
  const r = await prisma.progress.updateMany({ where: { userId: OWNER, lessonId, completedAt: null }, data: { completedAt: at } })
  return r.count === 1
}

/** 同一节第一次的两个上报并发时，两个 upsert 都会去 create，后一个撞唯一键（P2002）：重试一次就走 update */
async function upsertOnce(fn) {
  try { return await fn() } catch (e) { if (e.code === 'P2002') return fn(); throw e }
}
