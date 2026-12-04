// 登录只走以虎 One 统一登录（v0.2 起；空间口令整套已删）。浏览器里保存 / 自动填充的是平台账号，应用里没有第二个密码框。
//   GET /sso/login     → 302 平台授权页（SDK 生成 state，记在临时 cookie yh_sid）
//   GET /sso/callback  → 校验 state、用 code 换平台用户 → 写本应用会话 cookie（lib/session.js，7 天）→ 302 回原页面
//   GET /logout        → 清本应用会话，302 平台退出（换个账号登录后回到本应用）
//   /api/* 没会话      → 401 { code: 401, needLogin: true }，前端整页跳 sso/login
// 本地开发（没接平台 + DEV_USER=1）：一律当「本地开发用户」（userId=1），见 lib/platform.js
import { ws, devMode, devUser, localUserId, platformConfigured } from '../lib/platform.js'
import * as session from '../lib/session.js'
import * as settings from './settings.js'
import { VERSION } from '../lib/version.js'

/** 当前用户：{ id（本应用 userId）, platformId, name, dev }；没登录 null */
export function currentUser(req) {
  const dev = devUser()
  if (dev) return dev
  const s = session.verify(session.readCookie(req))
  return s ? { id: localUserId(s), platformId: s.platformId, name: s.name, dev: false } : null
}

const LOGIN_HINT = '登录已过期，请重新登录'

/** /api 的登录检查：没登录 401 + needLogin（不 302，平台规范 3.2-5） */
export function requireLogin(req, res, next) {
  const u = currentUser(req)
  if (u) { req.user = u; return next() }
  res.status(401).json({ code: 401, message: platformConfigured() || ws.enabled ? LOGIN_HINT : '没接以虎 One 统一登录；本地开发请设 DEV_USER=1', needLogin: true })
}

/** 登录后回到哪：只认本应用内的 / 或 /#/xxx，别的一律回首页（防开放跳转） */
export function safeNext(v) {
  const s = String(v || '/')
  return /^\/(#\/[\w\-/.?=&%]*)?$/.test(s) && !s.startsWith('//') ? s : '/'
}

function text(res, status, msg) {
  res.status(status).type('text/plain; charset=utf-8').send(msg)
}

export function ssoLogin(req, res) {
  const next = safeNext(req.query.next)
  if (ws.enabled) return ws.beginLogin(req, res, next)
  if (devMode()) return res.redirect(302, `..${next}`) // 相对 /sso/login 往上一级 = 应用首页（挂在 /apps/learn 下也对）
  text(res, 503, '这个应用还没接以虎 One 统一登录（缺 YH_CLIENT_ID / YH_CLIENT_SECRET / YH_APP_URL）。请从以虎 One 工作台打开；本地开发可设 DEV_USER=1。')
}

export async function ssoCallback(req, res) {
  if (!ws.enabled) return text(res, 503, '这个应用还没接以虎 One 统一登录，回调用不上。')
  let next
  try {
    next = await ws.finishLogin(req, { code: String(req.query.code || ''), state: String(req.query.state || '') })
  } catch (e) {
    return text(res, 401, `登录失败：${e.message}`)
  }
  const user = ws.currentUser(req)
  ws.logout(req) // SDK 的内存会话只用来核对 state，换到人以后就不要了
  if (!user?.id) return text(res, 401, '登录失败：平台没返回用户，请从以虎 One 重新打开')
  await rememberOwner(user)
  session.setSession(req, res, session.issue(user))
  res.redirect(302, next || '/')
}

export function logout(req, res) {
  session.clearSession(req, res)
  if (!ws.enabled) return res.redirect(302, './')
  ws.logout(req)
  res.redirect(302, ws.logoutUrl(req))
}

/** 第一个登录的平台用户记成空间主人（userId=1 那份数据是他的）；之后不再改 */
async function rememberOwner(user) {
  if (await settings.get('owner.platformUserId')) return
  await settings.set('owner.platformUserId', user.id)
  await settings.set('owner.name', String(user.name || '').slice(0, 40))
}

/** 前端启动时取：我是谁、是不是本地开发模式、哪些功能开着、版本号（和 /health 同源） */
export function me(req, features) {
  const u = req.user
  return { user: { id: u.id, name: u.name, platformId: u.platformId }, devMode: !!u.dev, features, version: VERSION }
}
