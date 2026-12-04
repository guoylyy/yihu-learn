// 本地开发模式：没接平台 + DEV_USER=1 → 「本地开发用户」（userId=1）；平台一配上 / 生产环境自动关掉
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { boot, putFile } from './helpers.js'
import { VERSION } from '../src/lib/version.js'

let t
before(async () => { t = await boot({ env: { DEV_USER: '1' } }) })
after(() => t.close())

test('DEV_USER=1：不用登录，/api/me 标出本地开发模式，接口照常', async () => {
  const me = await t.call('GET', '/api/me', undefined, { noCookie: true })
  assert.equal(me.status, 200)
  assert.deepEqual(me.body.data, { user: { id: 1, name: '本地开发用户', platformId: null }, devMode: true, features: { qiniu: false }, version: VERSION })
  assert.equal((await t.call('GET', '/api/today')).status, 200)
  assert.equal((await t.call('GET', '/api/settings')).status, 200)
})

test('DEV_USER=1：写的数据记在 userId=1', async () => {
  putFile(t.media, '写作/01 先想清楚.m4a')
  await t.call('POST', '/api/library/scan')
  const lesson = await t.prisma.lesson.findFirst()
  const n = await t.call('POST', '/api/notes', { lessonId: lesson.id, atSec: 5, body: '本地' })
  assert.equal((await t.prisma.note.findUnique({ where: { id: n.body.data.id } })).userId, 1)
  await t.call('POST', '/api/progress', { lessonId: lesson.id, positionSec: 10, durationSec: 100, deltaSec: 10 })
  assert.equal((await t.prisma.progress.findFirst()).userId, 1)
})

test('DEV_USER=1：/sso/login 直接回首页（相对路径，挂在 /apps/learn 下也对），回调 503', async () => {
  const r = await t.call('GET', '/sso/login?next=%2F%23%2Fnotes')
  assert.equal(r.status, 302)
  assert.equal(r.headers.get('location'), '../#/notes')
  assert.equal((await t.call('GET', '/sso/callback?code=x&state=y')).status, 503)
})

test('没设 DEV_USER、有 YH_APP_ID、或生产环境：本地开发模式都关掉，接口 401 + needLogin', async () => {
  const cases = [{ DEV_USER: '' }, { YH_APP_ID: 'learn' }, { YH_CLIENT_ID: 'learn' }, { NODE_ENV: 'production' }]
  for (const c of cases) {
    const saved = Object.fromEntries(Object.keys(c).map(k => [k, process.env[k]]))
    Object.assign(process.env, c)
    try {
      const r = await t.call('GET', '/api/me')
      assert.equal(r.status, 401, JSON.stringify(c))
      assert.equal(r.body.needLogin, true)
    } finally {
      for (const [k, v] of Object.entries(saved)) { if (v === undefined) delete process.env[k]; else process.env[k] = v }
    }
  }
  assert.equal((await t.call('GET', '/api/me')).status, 200, '恢复后又能用')
})
