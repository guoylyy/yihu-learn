import test from 'node:test'
import assert from 'node:assert/strict'
import { streak, studied, sumRange, reachedEnd } from '../src/lib/stats.js'
import { weekStart, addDays, clock, parseClock, dayInTz } from '../src/lib/dates.js'

const d = (date, seconds = 600, extra = {}) => ({ date, seconds, lessonsCompleted: 0, notesCount: 0, ...extra })

test('连续天数：今天学了从今天数，今天没学从昨天数，断一天就停', () => {
  const T = '2026-12-04'
  assert.equal(streak([d(T), d('2026-12-03'), d('2026-12-02')], T), 3)
  assert.equal(streak([d('2026-12-03'), d('2026-12-02')], T), 2, '今天还没学不算断')
  assert.equal(streak([d(T), d('2026-12-02')], T), 1, '12-03 断了')
  assert.equal(streak([d('2026-12-02')], T), 0, '昨天也没学就是 0')
  assert.equal(streak([], T), 0)
})

test('连续天数：不满 1 分钟不算学过，但听完一节或记了笔记算', () => {
  const T = '2026-12-04'
  assert.equal(studied(d(T, 30)), false)
  assert.equal(studied(d(T, 30, { lessonsCompleted: 1 })), true)
  assert.equal(studied(d(T, 0, { notesCount: 1 })), true)
  assert.equal(streak([d(T, 30), d('2026-12-03')], T), 1, '今天 30 秒不算，从昨天数')
  assert.equal(streak([d('2026-12-01'), d('2026-11-30'), d('2026-11-29')].concat([d('2026-12-03'), d('2026-12-02')]), T), 5, '跨月')
})

test('区间合计、周一、听满 90%', () => {
  const days = [d('2026-11-30', 120, { lessonsCompleted: 1 }), d('2026-12-02', 300, { lessonsCompleted: 2 }), d('2026-12-08', 999)]
  assert.deepEqual(sumRange(days, '2026-11-30', '2026-12-06'), { seconds: 420, lessonsCompleted: 3, notesCount: 0 })
  assert.equal(weekStart('2026-12-04'), '2026-11-30') // 周五 → 周一
  assert.equal(weekStart('2026-12-06'), '2026-11-30') // 周日算上一周
  assert.equal(weekStart('2026-11-30'), '2026-11-30')
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
  assert.equal(reachedEnd(90, 100), true)
  assert.equal(reachedEnd(89, 100), false)
  assert.equal(reachedEnd(10, 0), false, '不知道时长不判完成')
})

test('时间戳：秒 ↔ mm:ss；时区换日', () => {
  assert.equal(clock(200), '03:20')
  assert.equal(clock(1450), '24:10')
  assert.equal(clock(3725), '1:02:05')
  assert.equal(parseClock('03:20'), 200)
  assert.equal(parseClock('1:02:05'), 3725)
  assert.equal(parseClock('95'), 95)
  assert.equal(parseClock(12.7), 12)
  assert.equal(parseClock('3:75'), null)
  assert.equal(parseClock('abc'), null)
  assert.equal(dayInTz(new Date('2026-12-03T16:30:00Z'), 'Asia/Shanghai'), '2026-12-04')
})

test('本周进度条：周一到周日 7 天，满 30 分钟达标，标出今天和还没到的日子', async () => {
  const { weekBars, DAILY_GOAL_MINUTES } = await import('../src/lib/stats.js')
  const T = '2026-12-04' // 周五
  const bars = weekBars([d('2026-11-30', 30 * 60), d('2026-12-01', 29 * 60 + 59), d(T, 45 * 60), d('2026-11-29', 99 * 60)], weekStart(T), T)
  assert.equal(DAILY_GOAL_MINUTES, 30)
  assert.equal(bars.length, 7)
  assert.deepEqual(bars.map(b => b.date), ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06'])
  assert.deepEqual(bars.map(b => b.minutes), [30, 29, 0, 0, 45, 0, 0], '上周日的 99 分钟不算进本周')
  assert.deepEqual(bars.map(b => b.reached), [true, false, false, false, true, false, false], '正好 30 分钟算达标，29:59 不算')
  assert.deepEqual(bars.map(b => b.today), [false, false, false, false, true, false, false])
  assert.deepEqual(bars.map(b => b.future), [false, false, false, false, false, true, true])
})

test('笔记一行摘要：压成一行、按字取前 24 个，超了加省略号', async () => {
  const { noteHead } = await import('../src/lib/stats.js')
  assert.equal(noteHead('短的\n  一条'), '短的 一条')
  const long = '一二三四五六七八九十'.repeat(3)
  assert.equal(noteHead(long), `${long.slice(0, 24)}…`)
  assert.equal([...noteHead('😀'.repeat(30))].length, 25, 'emoji 不切坏')
  assert.equal(noteHead(''), '')
})
