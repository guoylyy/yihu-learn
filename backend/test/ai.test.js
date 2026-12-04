// AI 三处的降级：没配模型、配了但失败，都要 200 + 规则 / 模板结果 + 人话提示
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { boot, putFile } from './helpers.js'

let t, a, b, dead
before(async () => {
  t = await boot()
  putFile(t.media, '课A/01 目标.m4a')
  putFile(t.media, '课A/02 沟通.m4a')
  await t.call('POST', '/api/library/scan')
  ;[a, b] = await t.prisma.lesson.findMany({ orderBy: { sort: 'asc' } })
  // 一个总是 500 的「模型」
  dead = http.createServer((req, res) => { res.statusCode = 500; res.end('boom') }).listen(0)
  await new Promise(r => dead.once('listening', r))
})
after(() => { dead.close(); return t.close() })

const configure = async (baseUrl) => {
  for (const [key, value] of Object.entries({ 'ai.baseUrl': baseUrl, 'ai.apiKey': baseUrl ? 'k' : '', 'ai.model': baseUrl ? 'test-model' : '' })) {
    await t.prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } })
  }
}

test('① 课后三问：没配模型 → 固定模板 3 问；有笔记时从笔记追问', async () => {
  await configure('')
  let r = await t.call('GET', `/api/lessons/${a.id}/questions`)
  assert.equal(r.status, 200)
  assert.equal(r.body.data.by, 'template')
  assert.equal(r.body.data.questions.length, 3)
  assert.match(r.body.data.questions[0], /01 目标/)
  assert.match(r.body.data.notice, /没配 AI/)
  assert.ok(!r.body.data.questions.some(q => /感受/.test(q)), '不问空问题')
  await t.call('POST', '/api/notes', { lessonId: a.id, atSec: 200, body: '目标要可衡量' })
  r = await t.call('GET', `/api/lessons/${a.id}/questions`)
  assert.match(r.body.data.questions[0], /03:20.*目标要可衡量/)
})

test('① 课后三问：模型报错 → 仍 200，用模板，提示「AI 这次没回应」', async () => {
  await configure(`http://127.0.0.1:${dead.address().port}`)
  const r = await t.call('GET', `/api/lessons/${a.id}/questions`)
  assert.equal(r.status, 200)
  assert.equal(r.body.data.by, 'template')
  assert.equal(r.body.data.questions.length, 3)
  assert.match(r.body.data.notice, /AI 这次没回应/)
  await configure('http://127.0.0.1:1') // 连不上
  const r2 = await t.call('GET', `/api/lessons/${a.id}/questions`)
  assert.equal(r2.status, 200)
  assert.equal(r2.body.data.by, 'template')
})

test('② 今日推荐：模型失败也是 200，推荐由规则决定、理由用规则那句', async () => {
  await t.call('POST', '/api/progress', { lessonId: a.id, positionSec: 30, durationSec: 600 })
  await configure(`http://127.0.0.1:${dead.address().port}`)
  const r = await t.call('GET', '/api/today')
  assert.equal(r.status, 200)
  assert.equal(r.body.data.recommend.lessonId, b.id)
  assert.equal(r.body.data.recommend.by, 'template')
  assert.match(r.body.data.recommend.reason, /下一节/)
  await configure('')
  assert.match((await t.call('GET', '/api/today')).body.data.recommend.reason, /下一节/)
})

test('③ 周计划：没配 / 失败都按每天平均排 7 天，存成 Plan', async () => {
  await configure('')
  await t.call('PUT', '/api/settings', { weeklyMinutes: 140 })
  let r = await t.call('POST', '/api/plan')
  assert.equal(r.status, 200)
  assert.equal(r.body.data.by, 'rule')
  assert.equal(r.body.data.days.length, 7)
  assert.equal(r.body.data.targetMinutes, 140)
  assert.ok(r.body.data.days.every(d => d.items.length <= 2))
  assert.equal(r.body.data.days[0].items[0].lessonId, a.id, '先排没听完的那节')
  await configure(`http://127.0.0.1:${dead.address().port}`)
  r = await t.call('POST', '/api/plan')
  assert.equal(r.status, 200)
  assert.equal(r.body.data.by, 'rule')
  assert.match(r.body.data.notice, /AI 这次没回应/)
  assert.equal((await t.call('GET', '/api/plan')).body.data.id, r.body.data.id)
})

test('输出：生成文章草稿（模板）→ 存为 article → 列表 → 导出 .md', async () => {
  await configure(`http://127.0.0.1:${dead.address().port}`)
  let r = await t.call('POST', '/api/outputs/draft', { lessonId: a.id, qa: [{ q: '最关键的观点？', a: '目标要能衡量' }, { q: '第二问', a: '' }] })
  assert.equal(r.status, 200)
  assert.equal(r.body.data.by, 'template')
  const md = r.body.data.bodyMd
  assert.match(md, /^# 01 目标 · 学习笔记/)
  assert.match(md, /## 最关键的观点？\n\n目标要能衡量/)
  assert.ok(!md.includes('第二问'), '没回答的问题不进文章')
  assert.match(md, /## 课堂笔记\n\n- `03:20` 目标要可衡量/)
  assert.equal((await t.call('POST', '/api/outputs/draft', { lessonId: a.id, qa: [{ q: 'x', a: ' ' }] })).status, 400)

  r = await t.call('POST', '/api/outputs', { lessonId: a.id, title: '目标：我的理解', bodyMd: md, aiModel: 'template' })
  assert.equal(r.status, 200)
  assert.equal(r.body.data.kind, 'article')
  const list = (await t.call('GET', '/api/outputs')).body.data
  assert.equal(list.length, 1)
  assert.equal(list[0].excerpt, '目标要能衡量')
  const ex = await fetch(`${t.base}/api/outputs/${r.body.data.id}/export`, { headers: { Cookie: t.getCookie() } })
  assert.equal(ex.status, 200)
  assert.match(ex.headers.get('content-type'), /text\/markdown/)
  assert.match(ex.headers.get('content-disposition'), /filename\*=UTF-8''%E7%9B%AE%E6%A0%87%EF%BC%9A/)
  assert.equal(await ex.text(), md)
  assert.equal((await t.call('GET', '/api/stats')).body.data.outputs, 1)
})
