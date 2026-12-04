// 本应用的登录会话：统一登录回调换到平台用户后，写一个签名 cookie（7 天，HttpOnly，SameSite=Lax）。
// cookie 里只有「平台用户 id、显示名、过期时间」+ HMAC 签名，不存口令、不存 access_token；服务端不用存会话，重启不掉线。
// 签名密钥由平台注入的 YH_CLIENT_SECRET 派生（不进库、不进代码）；平台换了应用密钥，旧会话自然失效
import crypto from 'node:crypto'
import { basePathOf } from './yh-one.mjs'

export const COOKIE = 'learn_sid'
export const SESSION_DAYS = 7
const SDK_COOKIE = 'yh_sid' // SDK 发起授权时用来记 state 的临时会话，回调后清掉

function key() {
  const secret = process.env.YH_CLIENT_SECRET
  if (!secret) return null
  return crypto.createHash('sha256').update(`yihu-learn/session/v1\n${secret}`).digest()
}
const sign = (k, body) => crypto.createHmac('sha256', k).update(body).digest('base64url')

/** 发会话：{ id, name } 是平台用户 */
export function issue(user, now = Date.now()) {
  const k = key()
  if (!k) throw new Error('没配 YH_CLIENT_SECRET，不能发会话')
  const body = Buffer.from(JSON.stringify({ u: Number(user.id), n: String(user.name || '').slice(0, 40), e: now + SESSION_DAYS * 86400_000 })).toString('base64url')
  return `${body}.${sign(k, body)}`
}

/** 验会话：签名对、没过期 → { platformId, name, exp }；否则 null */
export function verify(token, now = Date.now()) {
  const k = key()
  const m = /^([\w-]+)\.([\w-]+)$/.exec(String(token || ''))
  if (!k || !m) return null
  const want = Buffer.from(sign(k, m[1]))
  const got = Buffer.from(m[2])
  if (want.length !== got.length || !crypto.timingSafeEqual(want, got)) return null
  try {
    const p = JSON.parse(Buffer.from(m[1], 'base64url').toString('utf8'))
    if (!Number.isInteger(p.u) || p.u <= 0 || !(p.e > now)) return null
    return { platformId: p.u, name: p.n || '', exp: p.e }
  } catch {
    return null
  }
}

export function readCookie(req, name = COOKIE) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim())
  }
  return null
}

/** cookie 限定在本应用的挂载路径下（平台经 Caddy 转发时带 X-Forwarded-Prefix: /apps/learn） */
const cookiePath = (req) => basePathOf(req) || '/'
const secure = (req) => (req.secure || req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '')

export function setSession(req, res, token) {
  res.append('Set-Cookie', `${COOKIE}=${token}; Path=${cookiePath(req)}; Max-Age=${SESSION_DAYS * 86400}; HttpOnly; SameSite=Lax${secure(req)}`)
  res.append('Set-Cookie', `${SDK_COOKIE}=; Path=${cookiePath(req)}; Max-Age=0; HttpOnly; SameSite=Lax`)
}

export function clearSession(req, res) {
  res.append('Set-Cookie', `${COOKIE}=; Path=${cookiePath(req)}; Max-Age=0; HttpOnly; SameSite=Lax${secure(req)}`)
}
