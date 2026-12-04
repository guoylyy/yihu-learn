// /api：除了 /api/auth/* 都要空间口令会话。路由保持薄，逻辑在 services/
import fs from 'node:fs'
import { Router } from 'express'
import { wrap, intId } from '../lib/http.js'
import { parseRange } from '../lib/range.js'
import { testConnect } from '../lib/qiniu.js'
import * as auth from '../services/auth.js'
import * as library from '../services/library.js'
import * as progress from '../services/progress.js'
import * as notes from '../services/notes.js'
import * as outputs from '../services/outputs.js'
import * as todaySvc from '../services/today.js'
import * as stats from '../services/stats.js'
import * as settings from '../services/settings.js'
import { about } from '../services/about.js'

const r = Router()
const id = (req, k = 'id') => intId(req.params[k])

// ---- 空间口令（免会话）----
r.get('/auth/state', wrap(async (req) => ({ hasPassword: await auth.hasPassword(), authed: await auth.verifyToken(auth.readCookie(req)) })))
r.post('/auth/setup', wrap(async (req, res) => { auth.setSession(req, res, await auth.setup(req.body?.password)); return { ok: true } }))
r.post('/auth/login', wrap(async (req, res) => { auth.setSession(req, res, await auth.login(req.body?.password, req.ip)); return { ok: true } }))
r.post('/auth/logout', wrap(async (req, res) => { auth.clearSession(req, res); return { ok: true } }))

r.use(async (req, res, next) => {
  try {
    if (await auth.verifyToken(auth.readCookie(req))) return next()
    res.status(401).json({ code: 401, message: '请先输入空间口令', needSetup: !(await auth.hasPassword()) })
  } catch (e) {
    next(e)
  }
})

// ---- 今天 / 指标 / 计划 ----
r.get('/today', wrap(() => todaySvc.today()))
r.get('/stats', wrap(() => stats.summary()))
r.get('/plan', wrap(() => todaySvc.currentPlan()))
r.post('/plan', wrap(() => todaySvc.generatePlan()))

// ---- 课程 ----
r.get('/courses', wrap(() => library.listCourses()))
r.post('/library/scan', wrap(() => library.scan()))
r.get('/courses/:id', wrap((req) => library.getCourse(id(req))))
r.get('/courses/:id/cover', wrap(async (req, res) => {
  res.setHeader('Cache-Control', 'private, max-age=3600')
  res.sendFile(await library.coverFile(id(req)))
}))
r.get('/lessons/:id', wrap((req) => library.getLesson(id(req))))

// 媒体流：必须支持 Range（206 + Content-Range），iOS Safari 才能拖进度、才肯播
r.get('/media/:id', wrap(async (req, res) => {
  const f = await library.mediaFile(id(req))
  res.setHeader('Accept-Ranges', 'bytes')
  res.setHeader('Content-Type', f.mime)
  res.setHeader('Cache-Control', 'private, max-age=0')
  const range = parseRange(req.headers.range, f.size)
  if (range === 'invalid') {
    res.status(416).setHeader('Content-Range', `bytes */${f.size}`)
    return res.end()
  }
  const { start, end } = range || { start: 0, end: f.size - 1 }
  if (range) {
    res.status(206)
    res.setHeader('Content-Range', `bytes ${start}-${end}/${f.size}`)
  }
  res.setHeader('Content-Length', end - start + 1)
  if (req.method === 'HEAD') return res.end()
  await new Promise((resolve) => {
    const s = fs.createReadStream(f.abs, { start, end })
    s.on('error', () => { res.destroy(); resolve() })
    res.on('close', () => { s.destroy(); resolve() })
    s.pipe(res)
  })
}))

// ---- 进度 ----
r.post('/progress', wrap((req) => progress.report({ ...req.body, lessonId: intId(req.body?.lessonId, 'lessonId') })))
r.post('/lessons/:id/done', wrap((req) => progress.markDone(id(req))))

// ---- 笔记 ----
r.get('/notes', wrap((req) => notes.list(req.query)))
r.post('/notes', wrap((req) => notes.create({ ...req.body, dedupeKey: undefined })))
r.patch('/notes/:id', wrap((req) => notes.update(id(req), req.body || {})))
r.delete('/notes/:id', wrap((req) => notes.remove(id(req))))

// ---- 输出 ----
r.get('/lessons/:id/questions', wrap((req) => outputs.questions(id(req))))
r.post('/outputs/draft', wrap((req) => outputs.draft(req.body || {})))
r.get('/outputs', wrap(() => outputs.list()))
r.post('/outputs', wrap((req) => outputs.create(req.body || {})))
r.get('/outputs/:id', wrap((req) => outputs.get(id(req))))
r.put('/outputs/:id', wrap((req) => outputs.update(id(req), req.body || {})))
r.delete('/outputs/:id', wrap((req) => outputs.remove(id(req))))
r.get('/outputs/:id/export', wrap(async (req, res) => {
  const f = await outputs.exportMd(id(req))
  res.setHeader('Content-Type', 'text/markdown; charset=utf-8')
  res.setHeader('Content-Disposition', `attachment; filename="output.md"; filename*=UTF-8''${encodeURIComponent(f.filename)}`)
  res.send(f.body)
}))

// ---- 设置 / 关于 ----
r.get('/settings', wrap(() => settings.publicSettings()))
r.put('/settings', wrap((req) => settings.update(req.body || {})))
r.post('/settings/password', wrap(async (req, res) => {
  auth.setSession(req, res, await auth.changePassword(req.body?.oldPassword, req.body?.newPassword))
  return { ok: true }
}))
// 测试连通：表单里填了就用表单的，SK 没填用已保存的。永远 200，结果在 data.ok / data.message
r.post('/settings/qiniu/test', wrap(async (req) => {
  const s = await settings.getAll()
  const q = req.body || {}
  return testConnect({ accessKey: q.accessKey || s['qiniu.accessKey'], secretKey: q.secretKey || s['qiniu.secretKey'], bucket: q.bucket || s['qiniu.bucket'] })
}))
r.get('/about', wrap(() => about()))

r.use((req, res) => res.status(404).json({ code: 404, message: `没有接口 ${req.method} ${req.path}` }))

export default r
