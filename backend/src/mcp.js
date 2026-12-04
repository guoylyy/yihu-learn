// AI 工具（MCP，无状态 Streamable HTTP，只回 JSON）。平台带 Bearer access_token 调用，没带一律 401。
// 只读工具声明 readOnlyHint；会改数据的不声明，平台会先让用户确认。
import { mcpUser, appUrl } from './lib/platform.js'
import { clock } from './lib/dates.js'
import { VERSION } from './lib/version.js'
import { prisma } from './lib/prisma.js'
import * as library from './services/library.js'
import * as todaySvc from './services/today.js'
import * as notes from './services/notes.js'
import * as progress from './services/progress.js'

const RO = { readOnlyHint: true }
const obj = (properties = {}, required = []) => ({ type: 'object', properties, required })
const fail = (status, message) => Object.assign(new Error(message), { status })

/** lesson_id 优先；没有就按章节名模糊找（多条要说清楚） */
async function findLesson(a) {
  if (a.lesson_id) return Number(a.lesson_id)
  if (!a.lesson_title) throw fail(400, '要给 lesson_id 或 lesson_title')
  const hits = await prisma.lesson.findMany({ where: { title: { contains: String(a.lesson_title) }, missing: false }, include: { course: true }, take: 5 })
  if (!hits.length) throw fail(404, `找不到章节「${a.lesson_title}」，先用 list_courses 看看有哪些`)
  if (hits.length > 1 && !hits.some(h => h.title === a.lesson_title)) throw fail(400, `有好几节：${hits.map(h => `《${h.course.title}》${h.title}（id ${h.id}）`).join('、')}，请给 lesson_id`)
  return (hits.find(h => h.title === a.lesson_title) || hits[0]).id
}

export const TOOLS = [
  {
    name: 'list_courses',
    description: '列出课程学习空间里的课程和学习进度。什么时候用：用户问「我有哪些课」「某门课学到哪了」「还有几节没听」。参数：category 只看这个分类（可选），with_lessons 为 true 时带上每节的 id、时长、是否听完。返回：按分类分组的课程，每门课有总节数、已完成节数、总时长（分钟）',
    inputSchema: obj({ category: { type: 'string', description: '分类名，如「管理」' }, with_lessons: { type: 'boolean', description: '是否列出每一节，默认 false' } }),
    annotations: RO,
    run: async (a) => {
      const { groups } = await library.listCourses()
      const out = []
      for (const g of groups.filter(g => !a.category || g.category === a.category)) {
        for (const c of g.courses) {
          const item = { id: c.id, title: c.title, category: c.category, lessons: c.lessonCount, completed: c.completedCount, minutes: Math.round(c.durationSec / 60), url: appUrl(`/courses/${c.id}`) }
          if (a.with_lessons) item.lessonList = (await library.getCourse(c.id)).lessons.map(l => ({ id: l.id, title: l.title, minutes: Math.round(l.durationSec / 60), done: !!l.completedAt, at: clock(l.positionSec) }))
          out.push(item)
        }
      }
      return { courses: out }
    }
  },
  {
    name: 'get_today_plan',
    description: '今天学什么。什么时候用：用户问「今天学什么」「我上次听到哪」「这周学了多少」。无参数。返回：continue 上次没听完的那节（含位置 mm:ss）、recommend 今日推荐一节和理由、stats 今日分钟 / 连续天数 / 本周完成节数、plan 本周计划里今天那天的安排（没生成过计划为 null）',
    inputSchema: obj(),
    annotations: RO,
    run: async () => {
      const t = await todaySvc.today()
      const plan = await todaySvc.currentPlan()
      const fmt = (x) => x && { lesson_id: x.lessonId, title: x.title, course: x.courseTitle, at: clock(x.positionSec), duration: clock(x.durationSec), url: appUrl(`/play/${x.lessonId}`) }
      return {
        continue: fmt(t.continue),
        recommend: t.recommend && { ...fmt(t.recommend), reason: t.recommend.reason },
        stats: t.stats,
        plan: plan ? plan.days.find(d => d.date === plan.today) || null : null
      }
    }
  },
  {
    name: 'search_notes',
    description: '搜课程笔记。什么时候用：用户问「我关于 xx 记过什么」「某门课的笔记」。参数：keyword 笔记里包含的词（可选），course_id 只看这门课（可选），limit 最多几条（默认 20，最多 100）。返回：笔记列表（课程、章节、时间点 mm:ss、内容、能跳回原处播放的链接），时间倒序',
    inputSchema: obj({ keyword: { type: 'string' }, course_id: { type: 'number' }, limit: { type: 'number' } }),
    annotations: RO,
    run: async (a) => {
      const rows = await notes.list({ q: a.keyword, courseId: a.course_id, limit: Math.min(Number(a.limit) || 20, 100) })
      return { notes: rows.map(n => ({ id: n.id, course: n.courseTitle, lesson: n.lessonTitle, lesson_id: n.lessonId, at: clock(n.atSec), body: n.body, createdAt: n.createdAt, url: appUrl(`/play/${n.lessonId}?t=${n.atSec}`) })) }
    }
  },
  {
    name: 'save_note',
    description: '记一条课程笔记（锚在某节的某个时间点）。什么时候用：用户说「帮我在 xx 这节记一下……」。参数：lesson_id 章节 id（不知道就给 lesson_title 章节名），at 时间点 mm:ss 或秒数（默认 0），body 笔记内容，dedupe_key 去重键（同一条笔记重试时用同一个键，只会存一次）。返回：笔记 id、时间点、是否命中去重（deduped）',
    inputSchema: obj({
      lesson_id: { type: 'number' }, lesson_title: { type: 'string' },
      at: { type: 'string', description: 'mm:ss 或秒数' }, body: { type: 'string' },
      dedupe_key: { type: 'string', description: '去重键，建议用对话 id + 序号' }
    }, ['body', 'dedupe_key']),
    run: async (a) => {
      if (!a.dedupe_key) throw fail(400, '要带 dedupe_key')
      const n = await notes.create({ lessonId: await findLesson(a), atSec: a.at ?? 0, body: a.body, dedupeKey: a.dedupe_key })
      return { id: n.id, lesson: n.lessonTitle, at: clock(n.atSec), deduped: !!n.deduped, url: appUrl(`/play/${n.lessonId}?t=${n.atSec}`) }
    }
  },
  {
    name: 'mark_lesson_done',
    description: '把一节标为听完了。什么时候用：用户说「xx 那节我听完了」。参数：lesson_id 章节 id（不知道就给 lesson_title 章节名）。返回：完成时间、这次是不是新标的（已经完成过的不重复计数）',
    inputSchema: obj({ lesson_id: { type: 'number' }, lesson_title: { type: 'string' } }),
    run: async (a) => {
      const lessonId = await findLesson(a)
      const r = await progress.markDone(lessonId)
      return { lesson_id: lessonId, completedAt: r.completedAt, justCompleted: r.justCompleted }
    }
  }
]

export function mountMcp(app) {
  app.get('/mcp', (req, res) => res.status(405).json({ jsonrpc: '2.0', error: { code: -32000, message: '只支持 POST（无状态，不开 SSE）' }, id: null }))
  app.post('/mcp', async (req, res) => {
    const { id, method, params } = req.body || {}
    const user = await mcpUser(req.headers.authorization).catch(() => null)
    if (!user) return res.status(401).json({ jsonrpc: '2.0', id: id ?? null, error: { code: -32001, message: '未授权：需要平台签发的 access_token（Authorization: Bearer …）' } })
    const reply = (result) => res.json({ jsonrpc: '2.0', id, result })
    const error = (code, message) => res.json({ jsonrpc: '2.0', id, error: { code, message } })
    if (id === undefined) return res.status(202).end() // 通知
    if (method === 'initialize') return reply({ protocolVersion: params?.protocolVersion || '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'learn', version: VERSION } })
    if (method === 'ping') return reply({})
    if (method === 'tools/list') return reply({ tools: TOOLS.map(({ run, ...t }) => t) })
    if (method === 'tools/call') {
      const tool = TOOLS.find(t => t.name === params?.name)
      if (!tool) return error(-32602, `没有工具 ${params?.name}`)
      try {
        const out = await tool.run(params.arguments || {})
        return reply({ content: [{ type: 'text', text: JSON.stringify(out) }], structuredContent: out })
      } catch (e) {
        if (!e.status) console.error('[learn] mcp', tool.name, e)
        return reply({ content: [{ type: 'text', text: e.status ? e.message : '出错了，请稍后再试' }], isError: true })
      }
    }
    return error(-32601, `不支持 ${method}`)
  })
}
