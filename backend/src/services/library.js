// 课程库：扫描本地媒体目录建课程 / 章节（幂等：课程按目录名、章节按相对路径），列表、详情、取媒体文件
import fs from 'node:fs'
import path from 'node:path'
import { prisma, OWNER } from '../lib/prisma.js'
import { notFound } from '../lib/http.js'
import { scanTree, probeDuration, resolveInside, MEDIA_TYPES } from '../lib/media.js'
import * as settings from './settings.js'

let scanning = null

/** 扫一遍媒体目录。重复扫不会重复建；文件不见了标 missing（进度、笔记保留），回来了再取消 */
export async function scan() {
  if (scanning) return scanning // 同时点两次只扫一遍
  scanning = (async () => {
    const root = await settings.mediaRoot()
    const tree = scanTree(root)
    const r = { root, exists: fs.existsSync(root), courses: tree.length, lessons: 0, added: 0, missing: 0 }
    const seenCourses = [], seenLessons = []
    for (const [ci, c] of tree.entries()) {
      const course = await prisma.course.upsert({
        where: { dirKey: c.dirKey },
        create: { dirKey: c.dirKey, title: c.title, category: c.category, description: c.description, cover: c.cover, sort: ci + 1 },
        update: { title: c.title, category: c.category, description: c.description, cover: c.cover, sort: ci + 1, missing: false }
      })
      seenCourses.push(course.id)
      for (const l of c.lessons) {
        const old = await prisma.lesson.findUnique({ where: { mediaKey: l.mediaKey } })
        // 时长只在新文件或文件大小变了时读（读文件头，很快）
        const durationSec = !old || old.sizeBytes !== l.sizeBytes || !old.durationSec ? probeDuration(l.abs) || old?.durationSec || 0 : old.durationSec
        const data = { courseId: course.id, title: l.title, mediaType: l.mediaType, sizeBytes: l.sizeBytes, sort: l.sort, durationSec, missing: false }
        const row = old ? await prisma.lesson.update({ where: { id: old.id }, data }) : await prisma.lesson.create({ data: { ...data, mediaKey: l.mediaKey } })
        if (!old) r.added++
        seenLessons.push(row.id)
        r.lessons++
      }
    }
    // 本地来源里这次没扫到的：标 missing
    const gone = await prisma.lesson.updateMany({ where: { id: { notIn: seenLessons }, missing: false, course: { source: 'local' } }, data: { missing: true } })
    await prisma.course.updateMany({ where: { id: { notIn: seenCourses }, missing: false, source: 'local' }, data: { missing: true } })
    r.missing = gone.count
    return r
  })()
  try { return await scanning } finally { scanning = null }
}

/** 所有在库的章节（按课程顺序、章节顺序），推荐和计划用 */
export async function allLessons() {
  const rows = await prisma.lesson.findMany({
    where: { missing: false, course: { missing: false } },
    include: { course: true },
    orderBy: [{ course: { sort: 'asc' } }, { courseId: 'asc' }, { sort: 'asc' }]
  })
  return rows.map(l => ({ id: l.id, title: l.title, courseId: l.courseId, courseTitle: l.course.title, category: l.course.category, sort: l.sort, durationSec: l.durationSec, mediaType: l.mediaType }))
}

export async function progressMap() {
  const rows = await prisma.progress.findMany({ where: { userId: OWNER } })
  return new Map(rows.map(p => [p.lessonId, p]))
}

const courseView = (c, lessons, pm) => {
  const done = lessons.filter(l => pm.get(l.id)?.completedAt).length
  return {
    id: c.id, title: c.title, category: c.category, description: c.description, hasCover: !!c.cover,
    lessonCount: lessons.length, completedCount: done,
    durationSec: lessons.reduce((s, l) => s + (l.durationSec || 0), 0),
    started: lessons.some(l => pm.has(l.id))
  }
}

/** 课程列表，按分类分组 */
export async function listCourses() {
  const [courses, pm] = await Promise.all([
    prisma.course.findMany({ where: { missing: false }, include: { lessons: { where: { missing: false } } }, orderBy: [{ sort: 'asc' }, { id: 'asc' }] }),
    progressMap()
  ])
  const list = courses.filter(c => c.lessons.length).map(c => courseView(c, c.lessons, pm))
  const groups = []
  for (const c of list) {
    let g = groups.find(x => x.category === c.category)
    if (!g) groups.push(g = { category: c.category, courses: [] })
    g.courses.push(c)
  }
  return { groups, total: list.length, mediaRoot: await settings.mediaRoot() }
}

const lessonView = (l, p) => ({
  id: l.id, title: l.title, mediaType: l.mediaType, durationSec: p?.durationSec || l.durationSec, sort: l.sort,
  positionSec: p?.positionSec || 0, completedAt: p?.completedAt || null, lastPlayedAt: p?.lastPlayedAt || null
})

export async function getCourse(id) {
  const c = await prisma.course.findUnique({ where: { id }, include: { lessons: { where: { missing: false }, orderBy: { sort: 'asc' } } } })
  if (!c || c.missing) throw notFound('课程不存在（可能目录被移走了，重新扫描试试）')
  const pm = await progressMap()
  return { ...courseView(c, c.lessons, pm), lessons: c.lessons.map(l => lessonView(l, pm.get(l.id))) }
}

/** 播放页要的：这一节 + 进度 + 同课程章节 */
export async function getLesson(id) {
  const l = await prisma.lesson.findUnique({ where: { id }, include: { course: true } })
  if (!l || l.missing) throw notFound('这一节不存在（可能文件被移走了，重新扫描试试）')
  const course = await getCourse(l.courseId)
  const p = await prisma.progress.findUnique({ where: { userId_lessonId: { userId: OWNER, lessonId: id } } })
  const idx = course.lessons.findIndex(x => x.id === id)
  return {
    ...lessonView(l, p),
    course: { id: course.id, title: course.title, category: course.category, lessonCount: course.lessonCount, completedCount: course.completedCount },
    lessons: course.lessons,
    prevId: course.lessons[idx - 1]?.id || null,
    nextId: course.lessons[idx + 1]?.id || null
  }
}

/** 媒体文件的绝对路径和类型（越出媒体目录的一律 404） */
export async function mediaFile(id) {
  const l = await prisma.lesson.findUnique({ where: { id } })
  if (!l || l.missing) throw notFound('这一节不存在')
  const abs = resolveInside(await settings.mediaRoot(), l.mediaKey)
  if (!abs || !fs.existsSync(abs)) throw notFound('媒体文件不见了，重新扫描试试')
  return { abs, size: fs.statSync(abs).size, mime: MEDIA_TYPES[path.extname(abs).toLowerCase()]?.mime || 'application/octet-stream' }
}

export async function coverFile(courseId) {
  const c = await prisma.course.findUnique({ where: { id: courseId } })
  if (!c?.cover) throw notFound('没有封面')
  const abs = resolveInside(await settings.mediaRoot(), `${c.dirKey}/${c.cover}`)
  if (!abs || !fs.existsSync(abs)) throw notFound('没有封面')
  return abs
}
