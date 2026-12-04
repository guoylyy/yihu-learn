import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { boot, putFile } from './helpers.js'

let t, a, b
before(async () => {
  t = await boot()
  putFile(t.media, '课A/01.m4a')
  putFile(t.media, '课B/01.mp4')
  await t.call('POST', '/api/library/scan')
  a = await t.prisma.lesson.findFirst({ where: { mediaKey: '课A/01.m4a' } })
  b = await t.prisma.lesson.findFirst({ where: { mediaKey: '课B/01.mp4' } })
})
after(() => t.close())

test('笔记 CRUD：建（mm:ss 时间戳）→ 列表倒序 → 按课程筛 → 改 → 删', async () => {
  let r = await t.call('POST', '/api/notes', { lessonId: a.id, atSec: '03:20', body: '目标要可衡量\n第二行' })
  assert.equal(r.status, 200)
  const n1 = r.body.data
  assert.equal(n1.atSec, 200)
  assert.equal(n1.courseTitle, '课A')
  r = await t.call('POST', '/api/notes', { lessonId: b.id, atSec: 5, body: '先想清楚再写' })
  const n2 = r.body.data

  let list = (await t.call('GET', '/api/notes')).body.data
  assert.deepEqual(list.map(n => n.id), [n2.id, n1.id], '时间倒序')
  list = (await t.call('GET', `/api/notes?courseId=${a.courseId}`)).body.data
  assert.deepEqual(list.map(n => n.id), [n1.id])
  list = (await t.call('GET', '/api/notes?q=想清楚')).body.data
  assert.deepEqual(list.map(n => n.id), [n2.id])

  r = await t.call('PATCH', `/api/notes/${n1.id}`, { atSec: '04:05', body: '改过了' })
  assert.equal(r.body.data.atSec, 245)
  assert.equal(r.body.data.body, '改过了')

  r = await t.call('DELETE', `/api/notes/${n2.id}`)
  assert.equal(r.status, 200)
  assert.equal((await t.call('GET', '/api/notes')).body.data.length, 1)
  assert.equal((await t.call('DELETE', `/api/notes/${n2.id}`)).status, 404)
  assert.equal((await t.call('GET', '/api/stats')).body.data.notes, 1)
})

test('笔记校验：空内容、错的时间戳 400；不存在的章节 404', async () => {
  assert.equal((await t.call('POST', '/api/notes', { lessonId: a.id, body: '  ' })).status, 400)
  assert.equal((await t.call('POST', '/api/notes', { lessonId: a.id, atSec: '3:99', body: 'x' })).status, 400)
  assert.equal((await t.call('POST', '/api/notes', { lessonId: 9999, body: 'x' })).status, 404)
})
