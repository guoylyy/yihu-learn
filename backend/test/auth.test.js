// 空间口令：首次设置、会话 cookie、校验、改口令
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { boot } from './helpers.js'

let t
before(async () => { t = await boot({ setup: false }) })
after(() => t.close())

test('首次进入：没口令时接口 401 + needSetup，设好口令拿到 7 天 HttpOnly cookie', async () => {
  let r = await t.call('GET', '/api/today')
  assert.equal(r.status, 401)
  assert.equal(r.body.needSetup, true)
  assert.deepEqual((await t.call('GET', '/api/auth/state')).body.data, { hasPassword: false, authed: false })
  assert.equal((await t.call('POST', '/api/auth/setup', { password: '12' })).status, 400, '太短')
  r = await t.call('POST', '/api/auth/setup', { password: 'family-2026' }, { headers: { 'X-Forwarded-Prefix': '/apps/learn' } })
  assert.equal(r.status, 200)
  const set = r.headers.get('set-cookie')
  assert.match(set, /learn_sid=/)
  assert.match(set, /HttpOnly/)
  assert.match(set, /Max-Age=604800/)
  assert.match(set, /Path=\/apps\/learn/, 'cookie 路径跟着平台挂载前缀')
  assert.equal((await t.call('GET', '/api/today')).status, 200)
  assert.equal((await t.call('POST', '/api/auth/setup', { password: 'other-pass' })).status, 400, '设过了不能再设')
  const hash = await t.prisma.setting.findUnique({ where: { key: 'auth.passwordHash' } })
  assert.match(hash.value, /^\$2[aby]\$10\$/, 'bcrypt 存库，不存明文')
})

test('口令校验：错的 401、对的发新会话；伪造 / 过期 cookie 不认', async () => {
  const good = t.getCookie()
  t.setCookie('')
  assert.equal((await t.call('POST', '/api/auth/login', { password: 'wrong' })).status, 401)
  assert.equal((await t.call('POST', '/api/auth/login', { password: 'family-2026' })).status, 200)
  assert.equal((await t.call('GET', '/api/stats')).status, 200)
  t.setCookie(good.replace(/.$/, c => (c === 'A' ? 'B' : 'A')))
  assert.equal((await t.call('GET', '/api/stats')).status, 401, '签名被改')
  t.setCookie(`learn_sid=${Date.now() - 1000}.abc`)
  assert.equal((await t.call('GET', '/api/stats')).status, 401, '过期')
  const { verifyToken, issue } = await import('../src/services/auth.js')
  const old = await issue(Date.now() - 8 * 86400_000)
  assert.equal(await verifyToken(old), false, '7 天前发的已经过期')
  t.setCookie(good)
})

test('改口令：原口令要对；改完旧会话失效，当前设备拿到新会话', async () => {
  assert.equal((await t.call('POST', '/api/auth/login', { password: 'family-2026' })).status, 200)
  const old = t.getCookie()
  assert.equal((await t.call('POST', '/api/settings/password', { oldPassword: 'nope', newPassword: 'new-pass-1' })).status, 400)
  assert.equal((await t.call('POST', '/api/settings/password', { oldPassword: 'family-2026', newPassword: 'new-pass-1' })).status, 200)
  assert.equal((await t.call('GET', '/api/stats')).status, 200, '当前设备继续用')
  const now = t.getCookie()
  t.setCookie(old)
  assert.equal((await t.call('GET', '/api/stats')).status, 401, '别的设备要重新输入')
  t.setCookie(now)
})

test('连续错 5 次锁 1 分钟（429）', async () => {
  const { resetFails } = await import('../src/services/auth.js')
  resetFails()
  for (let i = 0; i < 5; i++) assert.equal((await t.call('POST', '/api/auth/login', { password: 'x' }, { noCookie: true })).status, 401)
  assert.equal((await t.call('POST', '/api/auth/login', { password: 'new-pass-1' }, { noCookie: true })).status, 429)
  resetFails()
})

test('统一登录回调先占位：501 + 说明', async () => {
  const r = await t.call('GET', '/sso/callback')
  assert.equal(r.status, 501)
  assert.match(r.body.message, /v0\.2/)
})

test('健康检查免登录', async () => {
  const r = await t.call('GET', '/health', undefined, { noCookie: true })
  assert.equal(r.status, 200)
  assert.equal(r.body.ok, true)
})
