// 扫描幂等、时长读取、Range 206
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { boot, putFile } from './helpers.js'

let t
before(async () => {
  t = await boot()
  putFile(t.media, '管理入门/02 沟通.mp3')
  putFile(t.media, '管理入门/01 目标.m4a')
  putFile(t.media, '管理入门/10 复盘.m4a') // 自然排序：10 在 02 后面
  putFile(t.media, '管理入门/讲义.pdf') // 不是媒体，不算
  putFile(t.media, '写作课/第1讲.mp4', 10_000)
  putFile(t.media, '空目录/readme.txt')
  fs.writeFileSync(path.join(t.media, '写作课/course.json'), JSON.stringify({ title: '写作基本功', category: '写作', description: '把事情写清楚' }))
})
after(() => t.close())

test('扫描：一级目录 = 课程、媒体文件 = 章节，自然排序，course.json 生效', async () => {
  const r = await t.call('POST', '/api/library/scan')
  assert.equal(r.status, 200)
  assert.equal(r.body.data.courses, 2, '空目录（没有媒体文件）不算课程')
  assert.equal(r.body.data.lessons, 4)
  assert.equal(r.body.data.added, 4)
  const list = (await t.call('GET', '/api/courses')).body.data
  const cats = list.groups.map(g => g.category).sort()
  assert.deepEqual(cats, ['写作', '未分类'])
  const mgmt = list.groups.find(g => g.category === '未分类').courses[0]
  const detail = (await t.call('GET', `/api/courses/${mgmt.id}`)).body.data
  assert.deepEqual(detail.lessons.map(l => l.title), ['01 目标', '02 沟通', '10 复盘'])
  assert.equal(detail.lessons[1].mediaType, 'audio')
  assert.equal(list.groups.find(g => g.category === '写作').courses[0].title, '写作基本功')
})

test('扫描幂等：重复扫描不重复建，id 不变；文件删了标 missing，放回来恢复', async () => {
  const before = await t.prisma.lesson.findMany({ orderBy: { id: 'asc' } })
  const r = await t.call('POST', '/api/library/scan')
  assert.equal(r.body.data.added, 0)
  assert.equal(await t.prisma.course.count(), 2)
  const after = await t.prisma.lesson.findMany({ orderBy: { id: 'asc' } })
  assert.deepEqual(after.map(l => [l.id, l.mediaKey]), before.map(l => [l.id, l.mediaKey]))

  fs.renameSync(path.join(t.media, '管理入门/10 复盘.m4a'), path.join(t.dir, 'tmp.m4a'))
  const r2 = await t.call('POST', '/api/library/scan')
  assert.equal(r2.body.data.missing, 1)
  assert.equal(await t.prisma.lesson.count(), 4, '不删行（进度和笔记还挂着）')
  assert.equal(await t.prisma.lesson.count({ where: { missing: true } }), 1)
  fs.renameSync(path.join(t.dir, 'tmp.m4a'), path.join(t.media, '管理入门/10 复盘.m4a'))
  await t.call('POST', '/api/library/scan')
  assert.equal(await t.prisma.lesson.count({ where: { missing: true } }), 0)
  assert.equal(await t.prisma.lesson.count(), 4)
})

test('读时长：mp4 / m4a 的 moov/mvhd', async () => {
  const { probeDuration } = await import('../src/lib/media.js')
  const box = (type, body) => { const h = Buffer.alloc(8); h.writeUInt32BE(8 + body.length); h.write(type, 4, 'latin1'); return Buffer.concat([h, body]) }
  const mvhd = Buffer.alloc(100); mvhd.writeUInt32BE(1000, 12); mvhd.writeUInt32BE(42_500, 16) // timescale 1000，42.5 秒
  const f = path.join(t.dir, 'x.m4a')
  fs.writeFileSync(f, Buffer.concat([box('ftyp', Buffer.from('M4A isom')), box('free', Buffer.alloc(20)), box('moov', box('mvhd', mvhd))]))
  assert.equal(probeDuration(f), 43)
  fs.writeFileSync(f, Buffer.from('not a media file'))
  assert.equal(probeDuration(f), 0, '读不出就是 0，不抛')
})

test('Range：bytes=0-1023 回 206 和正确的 Content-Range；不带 Range 回 200；越界 416', async () => {
  const lesson = await t.prisma.lesson.findFirst({ where: { mediaKey: '写作课/第1讲.mp4' } })
  const r = await t.call('GET', `/api/media/${lesson.id}`, undefined, { headers: { Range: 'bytes=0-1023' }, raw: true })
  assert.equal(r.status, 206)
  assert.equal(r.headers.get('content-range'), 'bytes 0-1023/10000')
  assert.equal(r.headers.get('content-length'), '1024')
  assert.equal(r.headers.get('accept-ranges'), 'bytes')
  assert.equal(r.headers.get('content-type'), 'video/mp4')
  assert.equal(r.body.length, 1024)

  const tail = await t.call('GET', `/api/media/${lesson.id}`, undefined, { headers: { Range: 'bytes=9000-' }, raw: true })
  assert.equal(tail.status, 206)
  assert.equal(tail.headers.get('content-range'), 'bytes 9000-9999/10000')
  assert.equal(tail.body.length, 1000)

  const full = await t.call('GET', `/api/media/${lesson.id}`, undefined, { raw: true })
  assert.equal(full.status, 200)
  assert.equal(full.body.length, 10000)

  const bad = await t.call('GET', `/api/media/${lesson.id}`, undefined, { headers: { Range: 'bytes=20000-' }, raw: true })
  assert.equal(bad.status, 416)
  assert.equal(bad.headers.get('content-range'), 'bytes */10000')
})

test('Range 解析：后缀、截断、非法', async () => {
  const { parseRange } = await import('../src/lib/range.js')
  assert.equal(parseRange(undefined, 100), null)
  assert.deepEqual(parseRange('bytes=-10', 100), { start: 90, end: 99 })
  assert.deepEqual(parseRange('bytes=50-500', 100), { start: 50, end: 99 })
  assert.equal(parseRange('bytes=60-50', 100), 'invalid')
  assert.equal(parseRange('items=0-1', 100), 'invalid')
  assert.equal(parseRange('bytes=0-1,5-6', 100), 'invalid')
})

test('媒体：没有会话 401；越出媒体目录的 key 读不到', async () => {
  const lesson = await t.prisma.lesson.findFirst()
  const r = await t.call('GET', `/api/media/${lesson.id}`, undefined, { noCookie: true })
  assert.equal(r.status, 401)
  const evil = await t.prisma.lesson.create({ data: { courseId: lesson.courseId, title: 'x', mediaType: 'audio', mediaKey: '../../etc/hosts' } })
  const r2 = await t.call('GET', `/api/media/${evil.id}`)
  assert.equal(r2.status, 404)
})
