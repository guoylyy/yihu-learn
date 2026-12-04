// 学习输出：听完 → 3 个追问 → 自己写 → 生成文章草稿（Markdown）→ 存为 Output → 可导出 .md
import { prisma, OWNER } from '../lib/prisma.js'
import { badRequest, notFound } from '../lib/http.js'
import { templateQuestions, templateArticle, parseQuestions } from '../lib/templates.js'
import { clock } from '../lib/dates.js'
import * as ai from './ai.js'

async function lessonCtx(lessonId) {
  const l = await prisma.lesson.findUnique({ where: { id: Number(lessonId) }, include: { course: true } })
  if (!l) throw notFound('这一节不存在')
  const notes = await prisma.note.findMany({ where: { userId: OWNER, lessonId: l.id }, orderBy: { atSec: 'asc' }, take: 30 })
  return { lesson: l, courseTitle: l.course.title, lessonTitle: l.title, notes }
}

/** 课后三问：AI 可用时按课程名 + 章节名 + 已有笔记出题，不行用固定模板。永远 200 */
export async function questions(lessonId) {
  const c = await lessonCtx(lessonId)
  const r = await ai.withFallback(async (cfg) => parseQuestions(await ai.chat(cfg, [
    { role: 'system', content: '你是学习教练。根据课程、章节和学员笔记，提 3 个具体、能逼人动脑的追问（不要「你有什么感受」这种空问题）。只输出 JSON 字符串数组。' },
    { role: 'user', content: `课程：${c.courseTitle}\n章节：${c.lessonTitle}\n笔记：\n${c.notes.map(n => `${clock(n.atSec)} ${n.body}`).join('\n') || '（无）'}` }
  ])), () => templateQuestions(c))
  return { lessonId: c.lesson.id, lessonTitle: c.lessonTitle, courseTitle: c.courseTitle, questions: r.value, by: r.by, model: r.model || null, notice: r.notice || null }
}

/** 把回答整理成文章草稿（只生成，不保存） */
export async function draft({ lessonId, title, qa = [] }) {
  const c = await lessonCtx(lessonId)
  const answers = (Array.isArray(qa) ? qa : []).map(x => ({ q: String(x?.q || '').slice(0, 300), a: String(x?.a || '').slice(0, 5000) }))
  if (!answers.some(x => x.a.trim())) throw badRequest('先回答至少一个问题')
  const t = String(title || '').trim().slice(0, 100) || `${c.lessonTitle} · 学习笔记`
  const base = () => templateArticle({ title: t, courseTitle: c.courseTitle, lessonTitle: c.lessonTitle, qa: answers, notes: c.notes })
  const r = await ai.withFallback(async (cfg) => {
    const md = await ai.chat(cfg, [
      { role: 'system', content: '把学员对三个问题的回答整理成一篇通顺的中文 Markdown 短文：保留学员原意和例子，不编造，一级标题用给定标题，末尾保留「课堂笔记」列表。只输出 Markdown。' },
      { role: 'user', content: base() }
    ], { timeoutMs: 30000 })
    if (!md.trim().startsWith('#')) throw new Error('模型输出不是 Markdown 文章')
    return md.trim() + '\n'
  }, base)
  return { title: t, bodyMd: r.value, by: r.by, model: r.model || 'template', notice: r.notice || null }
}

const view = (o) => ({
  id: o.id, lessonId: o.lessonId, kind: o.kind, title: o.title, bodyMd: o.bodyMd, aiModel: o.aiModel, createdAt: o.createdAt, updatedAt: o.updatedAt,
  lessonTitle: o.lesson?.title, courseTitle: o.lesson?.course?.title, courseId: o.lesson?.courseId
})
const inc = { lesson: { include: { course: true } } }

function clean({ title, bodyMd, kind }) {
  const t = String(title ?? '').trim()
  const b = String(bodyMd ?? '').trim()
  if (!t) throw badRequest('标题不能空')
  if (!b) throw badRequest('正文不能空')
  if (b.length > 50000) throw badRequest('正文太长了（最多 5 万字）')
  return { title: t.slice(0, 100), bodyMd: b + '\n', kind: kind === 'summary' ? 'summary' : 'article' }
}

export async function create({ lessonId, title, bodyMd, kind, aiModel }) {
  const l = await prisma.lesson.findUnique({ where: { id: Number(lessonId) } })
  if (!l) throw notFound('这一节不存在')
  return view(await prisma.output.create({ data: { userId: OWNER, lessonId: l.id, ...clean({ title, bodyMd, kind }), aiModel: aiModel ? String(aiModel).slice(0, 100) : null }, include: inc }))
}

export async function list() {
  return (await prisma.output.findMany({ where: { userId: OWNER }, include: inc, orderBy: { createdAt: 'desc' } })).map(o => ({ ...view(o), bodyMd: undefined, excerpt: excerpt(o.bodyMd) }))
}

export async function get(id) {
  const o = await prisma.output.findFirst({ where: { id, userId: OWNER }, include: inc })
  if (!o) throw notFound('这篇输出不存在')
  return view(o)
}

export async function update(id, body) {
  await get(id)
  return view(await prisma.output.update({ where: { id }, data: clean(body), include: inc }))
}

export async function remove(id) {
  await get(id)
  await prisma.output.delete({ where: { id } })
  return { id }
}

/** 导出 .md：文件名用标题（去掉文件名里不能有的字符） */
export async function exportMd(id) {
  const o = await get(id)
  return { filename: `${o.title.replace(/[\\/:*?"<>|\n\r]+/g, ' ').trim() || 'output'}.md`, body: o.bodyMd }
}

function excerpt(md) {
  const line = String(md || '').split('\n').map(s => s.trim()).find(s => s && !s.startsWith('#') && !s.startsWith('>')) || ''
  return line.replace(/[*_`]/g, '').slice(0, 80)
}
