// 时间戳笔记：锚在某节的 mm:ss，点回去从那里接着播
import { prisma, OWNER } from '../lib/prisma.js'
import { badRequest, notFound } from '../lib/http.js'
import { parseClock } from '../lib/dates.js'
import { bump } from './stats.js'

const view = (n) => ({
  id: n.id, lessonId: n.lessonId, atSec: n.atSec, body: n.body, createdAt: n.createdAt, updatedAt: n.updatedAt,
  lessonTitle: n.lesson?.title, courseId: n.lesson?.courseId, courseTitle: n.lesson?.course?.title
})
const withLesson = { lesson: { include: { course: true } } }

function cleanBody(body) {
  const b = String(body ?? '').trim()
  if (!b) throw badRequest('笔记不能是空的')
  if (b.length > 5000) throw badRequest('一条笔记最多 5000 字')
  return b
}
function cleanAt(atSec) {
  const at = parseClock(atSec ?? 0)
  if (at === null) throw badRequest('时间点写成 mm:ss，如 03:20')
  return at
}

/** 时间倒序；可按课程、章节、关键词筛 */
export async function list({ courseId, lessonId, q, limit = 200 } = {}) {
  const rows = await prisma.note.findMany({
    where: {
      userId: OWNER,
      ...(lessonId ? { lessonId: Number(lessonId) } : courseId ? { lesson: { courseId: Number(courseId) } } : {}),
      ...(q ? { body: { contains: String(q) } } : {})
    },
    include: withLesson,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: Math.min(Number(limit) || 200, 500)
  })
  return rows.map(view)
}

/** 新建；带 dedupeKey 时同一个键只存一次（返回已有那条，deduped: true） */
export async function create({ lessonId, atSec, body, dedupeKey }) {
  const lesson = await prisma.lesson.findUnique({ where: { id: Number(lessonId) } })
  if (!lesson) throw notFound('这一节不存在')
  const key = dedupeKey ? String(dedupeKey).slice(0, 200) : null
  if (key) {
    const hit = await prisma.note.findUnique({ where: { dedupeKey: key }, include: withLesson })
    if (hit) return { ...view(hit), deduped: true }
  }
  const n = await prisma.note.create({ data: { userId: OWNER, lessonId: lesson.id, atSec: cleanAt(atSec), body: cleanBody(body), dedupeKey: key }, include: withLesson })
  await bump({ notesCount: 1 })
  return view(n)
}

export async function update(id, { atSec, body }) {
  const n = await prisma.note.findFirst({ where: { id, userId: OWNER } })
  if (!n) throw notFound('笔记不存在')
  const data = {}
  if (body !== undefined) data.body = cleanBody(body)
  if (atSec !== undefined) data.atSec = cleanAt(atSec)
  return view(await prisma.note.update({ where: { id }, data, include: withLesson }))
}

export async function remove(id) {
  const r = await prisma.note.deleteMany({ where: { id, userId: OWNER } })
  if (!r.count) throw notFound('笔记不存在')
  return { id }
}
