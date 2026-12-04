// 以虎 One 统一登录：/sso/login → 平台授权 → /sso/callback 换人、写 7 天会话；未登录 401 + needLogin；数据都记在 userId=1
// 平台用 fakePlatform 假一个（只实现 /api/sso/token），走的是真的 lib/yh-one.mjs
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { boot, fakePlatform, putFile } from './helpers.js'
import { VERSION } from '../src/lib/version.js'

const CHEN = { id: 96, name: '陈月婷', username: 'chenyt', roles: ['MEMBER'] }
const WANG = { id: 97, name: '王二', username: 'wanger', roles: ['MEMBER'] }
let t, yh, staticDir

before(async () => {
  yh = await fakePlatform({ 'code-chen': CHEN, 'code-wang': WANG })
  staticDir = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-static-'))
  fs.writeFileSync(path.join(staticDir, 'index.html'), '<!doctype html><div id="app"></div>')
  t = await boot({
    env: {
      YH_CLIENT_ID: 'learn', YH_CLIENT_SECRET: 'test-secret', YH_APP_URL: 'https://yh.example.com/apps/learn',
      YH_API_URL: yh.url, YH_WEB_URL: 'https://yh.example.com', STATIC_DIR: staticDir,
      DEV_USER: '1' // 接了平台时 DEV_USER 必须不起作用
    }
  })
})
after(() => { t.close(); yh.close(); fs.rmSync(staticDir, { recursive: true, force: true }) })

/** 走一遍完整登录：/sso/login 拿 state → /sso/callback 换人。返回回调的响应 */
async function login(code, next) {
  const go = await t.call('GET', `/sso/login${next ? `?next=${encodeURIComponent(next)}` : ''}`, undefined, { headers: { 'X-Forwarded-Prefix': '/apps/learn' } })
  assert.equal(go.status, 302)
  const state = new URL(go.headers.get('location')).searchParams.get('state')
  return t.call('GET', `/sso/callback?code=${code}&state=${state}`, undefined, { headers: { 'X-Forwarded-Prefix': '/apps/learn' } })
}

test('未登录：/api/* 一律 401 + needLogin（不 302），DEV_USER 在接了平台时不起作用', async () => {
  for (const url of ['/api/today', '/api/me', '/api/settings', '/api/media/1', '/api/auth/state']) {
    const r = await t.call('GET', url)
    assert.equal(r.status, 401, url)
    assert.equal(r.body.code, 401)
    assert.equal(r.body.needLogin, true)
  }
  assert.equal((await t.call('POST', '/api/notes', { lessonId: 1, body: 'x' })).status, 401)
})

test('免登录：/health 200；页面入口没登录 302 去平台授权', async () => {
  assert.equal((await t.call('GET', '/health')).status, 200)
  const r = await t.call('GET', '/')
  assert.equal(r.status, 302)
  assert.match(r.headers.get('location'), /^https:\/\/yh\.example\.com\/sso\/authorize\?/)
})

test('/sso/login：302 到平台授权页，带 client_id / redirect_uri / state；临时 cookie 限定在 /apps/learn', async () => {
  const r = await t.call('GET', '/sso/login', undefined, { headers: { 'X-Forwarded-Prefix': '/apps/learn' }, noCookie: true })
  assert.equal(r.status, 302)
  const u = new URL(r.headers.get('location'))
  assert.equal(u.origin + u.pathname, 'https://yh.example.com/sso/authorize')
  assert.equal(u.searchParams.get('client_id'), 'learn')
  assert.equal(u.searchParams.get('redirect_uri'), 'https://yh.example.com/apps/learn/sso/callback')
  assert.ok(u.searchParams.get('state').length >= 16)
  assert.match(r.headers.get('set-cookie'), /yh_sid=.+; Path=\/apps\/learn; HttpOnly; SameSite=Lax/)
})

test('/sso/callback：state 不对 401，code 无效 401，都不发会话', async () => {
  const go = await t.call('GET', '/sso/login')
  assert.ok(new URL(go.headers.get('location')).searchParams.get('state'))
  const bad = await t.call('GET', '/sso/callback?code=code-chen&state=forged-state-xxxxxxxx')
  assert.equal(bad.status, 401)
  assert.match(bad.body, /state/)
  const r = await login('code-nobody')
  assert.equal(r.status, 401)
  assert.match(r.body, /code 无效/)
  assert.ok(!/learn_sid=[^;]+/.test(r.headers.getSetCookie().join('\n')) || /learn_sid=;/.test(r.headers.getSetCookie().join('\n')))
  assert.equal((await t.call('GET', '/api/me')).status, 401)
})

test('/sso/callback 换人成功：7 天 HttpOnly + SameSite=Lax 会话，回到原来那页；平台收到 Basic 凭证和 code', async () => {
  const r = await login('code-chen', '/#/play/3')
  assert.equal(r.status, 302)
  assert.equal(r.headers.get('location'), '/apps/learn/#/play/3', '回到登录前那一页')
  const sets = r.headers.getSetCookie()
  const sid = sets.find(s => s.startsWith('learn_sid=') && !s.startsWith('learn_sid=;'))
  assert.ok(sid, '发了本应用会话')
  assert.match(sid, /Path=\/apps\/learn/)
  assert.match(sid, /Max-Age=604800/)
  assert.match(sid, /HttpOnly/)
  assert.match(sid, /SameSite=Lax/)
  assert.doesNotMatch(sid, /test-secret|tok/, 'cookie 里不放密钥、不放 access_token')
  assert.ok(sets.some(s => /^yh_sid=; .*Max-Age=0/.test(s)), '授权用的临时 cookie 清掉')
  const tokenCall = yh.calls.find(c => c.url === '/api/sso/token' && c.body.code === 'code-chen')
  assert.equal(tokenCall.auth, 'Basic ' + Buffer.from('learn:test-secret').toString('base64'))
  assert.equal(tokenCall.body.redirect_uri, 'https://yh.example.com/apps/learn/sso/callback')

  const me = await t.call('GET', '/api/me')
  assert.equal(me.status, 200)
  assert.deepEqual(me.body.data, { user: { id: 1, name: '陈月婷', platformId: 96 }, devMode: false, features: { qiniu: false }, version: VERSION })
  assert.equal((await t.call('GET', '/api/today')).status, 200)
  assert.equal((await t.call('GET', '/')).status, 200, '登录后页面入口直接给 index.html')
})

test('登录后跳回只认本应用内的地址（防开放跳转）', async () => {
  const { safeNext } = await import('../src/services/auth.js')
  assert.equal(safeNext('/#/notes'), '/#/notes')
  assert.equal(safeNext('/'), '/')
  for (const bad of ['//evil.com', 'https://evil.com', '/\\evil.com', '/#/x"><script>', '', undefined]) assert.equal(safeNext(bad), '/', String(bad))
})

test('会话：签名被改、过期、换了应用密钥都不认', async () => {
  const good = t.getCookie()
  const sid = /learn_sid=([^;]+)/.exec(good)[1]
  const [body, sig] = sid.split('.')
  const forged = Buffer.from(JSON.stringify({ u: 1, n: 'x', e: Date.now() + 1e9 })).toString('base64url')
  t.setCookie(`learn_sid=${forged}.${sig}`)
  assert.equal((await t.call('GET', '/api/me')).status, 401, '改了内容')
  t.setCookie(`learn_sid=${body}.${sig.replace(/.$/, c => (c === 'A' ? 'B' : 'A'))}`)
  assert.equal((await t.call('GET', '/api/me')).status, 401, '改了签名')
  const s = await import('../src/lib/session.js')
  assert.equal(s.verify(s.issue(CHEN, Date.now() - 8 * 86400_000)), null, '7 天前发的已过期')
  assert.ok(s.verify(s.issue(CHEN, Date.now() - 6 * 86400_000)), '6 天前发的还有效')
  const tok = s.issue(CHEN)
  process.env.YH_CLIENT_SECRET = 'rotated'
  assert.equal(s.verify(tok), null, '平台换了应用密钥，旧会话失效')
  process.env.YH_CLIENT_SECRET = 'test-secret'
  t.setCookie(good)
  assert.equal((await t.call('GET', '/api/me')).status, 200)
})

test('数据归属：已有 userId=1 的进度照常可见；新写的笔记记在 userId=1；第一个登录的人记成空间主人', async () => {
  putFile(t.media, '管理入门/01 目标.m4a')
  await t.call('POST', '/api/library/scan')
  const lesson = await t.prisma.lesson.findFirst()
  // 模拟 v0.1 留下的数据（userId=1）
  await t.prisma.progress.create({ data: { userId: 1, lessonId: lesson.id, positionSec: 30, durationSec: 100, lastPlayedAt: new Date() } })
  const c = (await t.call('GET', '/api/today')).body.data.continue
  assert.equal(c.lessonId, lesson.id)
  assert.equal(c.positionSec, 30, '统一登录进来看到的是原来那份进度')

  const n = await t.call('POST', '/api/notes', { lessonId: lesson.id, atSec: 12, body: '陈记的' })
  assert.equal(n.status, 200)
  assert.equal((await t.prisma.note.findUnique({ where: { id: n.body.data.id } })).userId, 1)
  const owner = await t.prisma.setting.findUnique({ where: { key: 'owner.platformUserId' } })
  assert.equal(owner.value, '96')

  // 第二个平台用户：单人模式下同一份数据（和 v0.1 共用口令一样），空间主人不变
  const r = await login('code-wang')
  assert.equal(r.status, 302)
  assert.equal(r.headers.get('location'), '/apps/learn/')
  assert.equal((await t.call('GET', '/api/me')).body.data.user.name, '王二')
  assert.equal((await t.call('GET', '/api/notes')).body.data.length, 1)
  assert.equal((await t.prisma.setting.findUnique({ where: { key: 'owner.platformUserId' } })).value, '96')
  assert.equal(await t.prisma.note.count({ where: { NOT: { userId: 1 } } }), 0)
})

test('口令接口已删：登录后 /api/auth/* 404，设置里没有口令项', async () => {
  for (const [m, u] of [['GET', '/api/auth/state'], ['POST', '/api/auth/setup'], ['POST', '/api/auth/login'], ['POST', '/api/auth/logout'], ['POST', '/api/settings/password']]) {
    assert.equal((await t.call(m, u, m === 'POST' ? { password: 'x' } : undefined)).status, 404, `${m} ${u}`)
  }
  const s = (await t.call('GET', '/api/settings')).body.data
  assert.equal(JSON.stringify(s).includes('password'), false)
  assert.equal(s.qiniu, null, '七牛暂缓：开关关着时不给前端')
  assert.equal((await t.call('POST', '/api/settings/qiniu/test', {})).status, 404)
})

test('一次性迁移：清掉 auth.passwordHash / auth.sessionSecret，别的设置不动', async () => {
  for (const [key, value] of [['auth.passwordHash', '$2b$10$x'], ['auth.sessionSecret', 'abc'], ['weeklyMinutes', '240']]) {
    await t.prisma.setting.upsert({ where: { key }, create: { key, value }, update: { value } })
  }
  const dir = path.resolve(import.meta.dirname, '../prisma/migrations')
  const m = fs.readdirSync(dir).find(x => x.endsWith('_drop_space_password'))
  assert.ok(m, '有这条迁移')
  await t.prisma.$executeRawUnsafe(fs.readFileSync(path.join(dir, m, 'migration.sql'), 'utf8').replace(/^--.*$/gm, '').trim())
  const keys = (await t.prisma.setting.findMany()).map(s => s.key)
  assert.ok(!keys.includes('auth.passwordHash') && !keys.includes('auth.sessionSecret'))
  assert.ok(keys.includes('weeklyMinutes') && keys.includes('owner.platformUserId'))
})

test('/logout：清本应用会话，302 到平台退出（回来时回到本应用）', async () => {
  const r = await t.call('GET', '/logout', undefined, { headers: { 'X-Forwarded-Prefix': '/apps/learn' } })
  assert.equal(r.status, 302)
  assert.equal(r.headers.get('location'), `https://yh.example.com/logout?redirect=${encodeURIComponent('/apps/learn/')}`)
  assert.ok(r.headers.getSetCookie().some(s => /^learn_sid=; .*Max-Age=0/.test(s)))
  assert.equal((await t.call('GET', '/api/me')).status, 401)
})
