import test from 'node:test'
import assert from 'node:assert/strict'
import { pickContinue, recommend, evenPlan, planQueue } from '../src/lib/recommend.js'

// A 课（管理）3 节、B 课（管理）2 节、C 课（写作）1 节
const L = (id, courseId, sort, durationSec, category = '管理') => ({ id, courseId, sort, durationSec, category, title: `L${id}`, courseTitle: `C${courseId}` })
const lessons = [L(1, 1, 1, 600), L(2, 1, 2, 900), L(3, 1, 3, 1200), L(4, 2, 1, 1800), L(5, 2, 2, 300), L(6, 3, 1, 120, '写作')]
const P = (entries) => new Map(entries.map(([id, done, at]) => [id, { positionSec: 10, durationSec: 100, completedAt: done ? new Date() : null, lastPlayedAt: new Date(at) }]))

test('一节都没听过：没有继续学习，推荐第一门课第一节', () => {
  assert.equal(pickContinue(lessons, new Map()), null)
  const r = recommend(lessons, new Map())
  assert.equal(r.lesson.id, 1)
  assert.equal(r.rule, 'first')
})

test('上次那节没听完：继续学习是它，推荐同课程下一节', () => {
  const pm = P([[1, true, '2026-12-01'], [2, false, '2026-12-02']])
  const c = pickContinue(lessons, pm)
  assert.equal(c.lesson.id, 2)
  assert.equal(c.kind, 'resume')
  const r = recommend(lessons, pm, c.lesson.id)
  assert.equal(r.lesson.id, 3)
  assert.equal(r.rule, 'next')
  assert.match(r.reason, /下一节/)
})

test('上次那节听完了：继续学习是同课程下一节（kind=next）', () => {
  const pm = P([[1, true, '2026-12-02']])
  const c = pickContinue(lessons, pm)
  assert.equal(c.lesson.id, 2)
  assert.equal(c.kind, 'next')
})

test('同课程学完：推荐同分类未完成里最短的一节，再不行别的分类最短', () => {
  const pm = P([[1, true, '2026-12-01'], [2, true, '2026-12-02'], [3, true, '2026-12-03']])
  assert.equal(pickContinue(lessons, pm), null)
  const r = recommend(lessons, pm)
  assert.equal(r.lesson.id, 5, 'B 课第 2 节 5 分钟，比第 1 节 30 分钟短')
  assert.equal(r.rule, 'category')
  assert.match(r.reason, /同属「管理」.*5 分钟/)
  const pm2 = P([[1, true, '1'], [2, true, '2'], [3, true, '3'], [4, true, '4'], [5, true, '2026-12-05']])
  const r2 = recommend(lessons, pm2)
  assert.equal(r2.lesson.id, 6)
  assert.equal(r2.rule, 'shortest')
  const all = P(lessons.map((l, i) => [l.id, true, `2026-12-0${i + 1}`]))
  assert.equal(recommend(lessons, all), null, '全部学完')
})

test('周计划按每天平均：每天 1–2 节，第二节放得下才排', () => {
  const pm = P([[1, true, '2026-12-01']])
  const q = planQueue(lessons, pm)
  assert.deepEqual(q.map(l => l.id), [2, 3, 4, 5, 6])
  const dates = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7']
  const plan = evenPlan(q, 210, dates) // 每天 30 分钟
  assert.equal(plan.length, 7)
  assert.deepEqual(plan[0].items.map(i => i.lessonId), [2], '15 + 20 > 30，第一天只排 1 节')
  assert.deepEqual(plan[1].items.map(i => i.lessonId), [3])
  assert.deepEqual(plan[2].items.map(i => i.lessonId), [4], '30 分钟那节单独一天')
  assert.deepEqual(plan[3].items.map(i => i.lessonId), [5, 6], '5 + 2 分钟放得下两节')
  assert.ok(plan.every(d => d.items.length <= 2))
})
