// 今天页接口：本周进度（7 天条形）+ 最近笔记 3 条；有数据 / 没数据两种
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { boot, putFile } from './helpers.js'

let t
before(async () => { t = await boot() })
after(() => t.close())

test('没数据：本周 7 天都是 0、目标按每周可投入，最近笔记为空', async () => {
  const r = await t.call('GET', '/api/today')
  assert.equal(r.status, 200)
  const d = r.body.data
  assert.equal(d.week.days.length, 7)
  assert.ok(d.week.days.every(x => x.minutes === 0 && !x.reached))
  assert.equal(d.week.days.filter(x => x.today).length, 1, '今天只有一条')
  assert.equal(d.week.days.find(x => x.today).date, d.today, '页头日期和本周进度的「今天」是同一天（按设置的时区）')
  assert.equal(d.week.minutes, 0)
  assert.equal(d.week.targetMinutes, 210, '默认每周 210 分钟')
  assert.equal(d.week.goalPerDay, 30)
  assert.deepEqual(d.recentNotes, [])
})

test('有数据：今天学满 30 分钟达标；最近笔记取最新 3 条，带时间点、课程、首 24 字', async () => {
  putFile(t.media, '管理入门/01 目标.m4a')
  putFile(t.media, '管理入门/02 沟通.m4a')
  await t.call('POST', '/api/library/scan')
  const lessons = await t.prisma.lesson.findMany({ orderBy: { sort: 'asc' } })
  await t.call('PUT', '/api/settings', { weeklyMinutes: 300 })
  // 今天听了 31 分钟（单次上报的播放秒数有上限，这里直接写 DailyStat）
  const today = (await t.call('GET', '/api/today')).body.data.week.days.find(x => x.today).date
  await t.prisma.dailyStat.upsert({ where: { userId_date: { userId: 1, date: today } }, create: { userId: 1, date: today, seconds: 31 * 60 }, update: { seconds: 31 * 60 } })
  const bodies = ['第一条', '第二条', '第三条：这一条特别长，超过二十四个字的部分要被截掉，只留开头', '第四条']
  for (const [i, body] of bodies.entries()) {
    assert.equal((await t.call('POST', '/api/notes', { lessonId: lessons[i % 2].id, atSec: 60 * i + 5, body })).status, 200)
  }
  const d = (await t.call('GET', '/api/today')).body.data
  const td = d.week.days.find(x => x.today)
  assert.ok(td.minutes >= 31 && td.reached, '今天达标')
  assert.equal(d.week.targetMinutes, 300)
  assert.equal(d.week.minutes, d.week.days.reduce((a, x) => a + x.minutes, 0))
  assert.equal(d.recentNotes.length, 3, '最多 3 条')
  assert.deepEqual(d.recentNotes.map(n => n.head.slice(0, 3)), ['第四条', '第三条', '第二条'], '按时间倒序')
  const long = d.recentNotes[1]
  assert.equal([...long.head].length, 25, '24 字 + 省略号')
  assert.ok(long.head.endsWith('…'))
  assert.equal(long.atSec, 125)
  assert.equal(long.courseTitle, '管理入门')
  assert.equal(long.lessonId, lessons[0].id, '点了回到那一节')
})
