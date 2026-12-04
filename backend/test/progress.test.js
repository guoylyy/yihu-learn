// 续播 upsert、完成判定、学习时长
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { boot, putFile } from './helpers.js'

let t, a, b
before(async () => {
  t = await boot()
  putFile(t.media, '课A/01.m4a')
  putFile(t.media, '课A/02.m4a')
  await t.call('POST', '/api/library/scan')
  ;[a, b] = await t.prisma.lesson.findMany({ orderBy: { sort: 'asc' } })
})
after(() => t.close())

test('续播：同一节多次上报只有一条进度，位置取最新；播放页拿到上次位置', async () => {
  let r = await t.call('POST', '/api/progress', { lessonId: a.id, positionSec: 200, durationSec: 1450, deltaSec: 10 })
  assert.equal(r.status, 200)
  r = await t.call('POST', '/api/progress', { lessonId: a.id, positionSec: 640, durationSec: 1450, deltaSec: 10 })
  assert.equal(r.body.data.positionSec, 640)
  assert.equal(await t.prisma.progress.count({ where: { lessonId: a.id } }), 1)
  const lesson = (await t.call('GET', `/api/lessons/${a.id}`)).body.data
  assert.equal(lesson.positionSec, 640)
  assert.equal(lesson.durationSec, 1450, '播放器回填的时长写回章节')
  assert.equal(lesson.completedAt, null)
  const today = (await t.call('GET', '/api/today')).body.data
  assert.equal(today.continue.lessonId, a.id)
  assert.equal(today.continue.positionSec, 640)
  assert.equal(today.recommend.lessonId, b.id, '推荐同课程下一节')
})

test('sendBeacon 发的 text/plain 也认', async () => {
  const r = await fetch(`${t.base}/api/progress`, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8', Cookie: t.getCookie() }, body: JSON.stringify({ lessonId: a.id, positionSec: 700, durationSec: 1450 }) })
  assert.equal(r.status, 200)
  assert.equal((await t.prisma.progress.findFirst({ where: { lessonId: a.id } })).positionSec, 700)
})

test('完成判定：听到 90% 写 completedAt，只记一次完成', async () => {
  let r = await t.call('POST', '/api/progress', { lessonId: a.id, positionSec: 1300, durationSec: 1450 })
  assert.equal(r.body.data.completedAt, null, '1300/1450 = 89.7%，还没到')
  r = await t.call('POST', '/api/progress', { lessonId: a.id, positionSec: 1306, durationSec: 1450 })
  assert.ok(r.body.data.completedAt, '1306/1450 ≥ 90%')
  assert.equal(r.body.data.justCompleted, true)
  r = await t.call('POST', '/api/progress', { lessonId: a.id, positionSec: 1450, durationSec: 1450 })
  assert.equal(r.body.data.justCompleted, false)
  const s = (await t.call('GET', '/api/stats')).body.data
  assert.equal(s.completedLessons, 1)
  assert.equal(s.weekCompleted, 1)
})

test('结尾处 pause 和 ended 两个上报同时到：只记一次完成', async () => {
  putFile(t.media, '课A/03.m4a')
  await t.call('POST', '/api/library/scan')
  const c = await t.prisma.lesson.findFirst({ where: { mediaKey: '课A/03.m4a' } })
  const before = (await t.call('GET', '/api/stats')).body.data.weekCompleted
  const rs = await Promise.all(Array.from({ length: 4 }, () => t.call('POST', '/api/progress', { lessonId: c.id, positionSec: 600, durationSec: 600, deltaSec: 1 })))
  assert.ok(rs.every(r => r.status === 200), JSON.stringify(rs.map(r => r.status)))
  assert.equal(rs.filter(r => r.body.data.justCompleted).length, 1)
  assert.equal((await t.call('GET', '/api/stats')).body.data.weekCompleted, before + 1)
  assert.equal(await t.prisma.progress.count({ where: { lessonId: c.id } }), 1)
  await t.prisma.progress.deleteMany({ where: { lessonId: c.id } })
  await t.prisma.dailyStat.updateMany({ data: { lessonsCompleted: { decrement: 1 } } })
  await t.prisma.lesson.update({ where: { id: c.id }, data: { missing: true } })
})

test('手动「听完了」：没听也能标；再点不重复计数', async () => {
  let r = await t.call('POST', `/api/lessons/${b.id}/done`)
  assert.equal(r.status, 200)
  assert.equal(r.body.data.justCompleted, true)
  r = await t.call('POST', `/api/lessons/${b.id}/done`)
  assert.equal(r.body.data.justCompleted, false)
  assert.equal((await t.call('GET', '/api/stats')).body.data.weekCompleted, 2)
  const today = (await t.call('GET', '/api/today')).body.data
  assert.equal(today.allDone, true)
  assert.equal(today.recommend, null)
})

test('学习时长按实际播放累计（deltaSec），一次最多记 2 分钟；位置非法 400', async () => {
  const before = (await t.prisma.dailyStat.findFirst()).seconds
  await t.call('POST', '/api/progress', { lessonId: a.id, positionSec: 10, durationSec: 1450, deltaSec: 99999 })
  assert.equal((await t.prisma.dailyStat.findFirst()).seconds, before + 120)
  const r = await t.call('POST', '/api/progress', { lessonId: a.id, positionSec: -3 })
  assert.equal(r.status, 400)
  const r2 = await t.call('POST', '/api/progress', { lessonId: 99999, positionSec: 3 })
  assert.equal(r2.status, 404)
})
