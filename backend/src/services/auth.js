// 空间口令：第一次进来设口令（bcrypt 存 Setting），之后每次会话校验；会话是签名 cookie，7 天
import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'
import { badRequest, unauthorized, HttpError } from '../lib/http.js'
import * as settings from './settings.js'

export const COOKIE = 'learn_sid'
export const SESSION_DAYS = 7
const MIN_LEN = 4

const sign = (secret, exp) => crypto.createHmac('sha256', secret).update(`learn.${exp}`).digest('base64url')

export async function hasPassword() {
  return !!(await settings.get('auth.passwordHash'))
}

export async function issue(now = Date.now()) {
  const exp = now + SESSION_DAYS * 86400_000
  return `${exp}.${sign(await settings.sessionSecret(), exp)}`
}

export async function verifyToken(token, now = Date.now()) {
  const m = /^(\d+)\.([\w-]+)$/.exec(String(token || ''))
  if (!m || Number(m[1]) < now) return false
  const want = Buffer.from(sign(await settings.sessionSecret(), m[1]))
  const got = Buffer.from(m[2])
  return want.length === got.length && crypto.timingSafeEqual(want, got)
}

function checkNew(pw) {
  const p = String(pw ?? '')
  if (p.length < MIN_LEN) throw badRequest(`口令至少 ${MIN_LEN} 位`)
  if (p.length > 128) throw badRequest('口令太长了')
  return p
}

/** 只在还没有口令时能设 */
export async function setup(password) {
  if (await hasPassword()) throw badRequest('口令已经设过了，请直接输入口令')
  await settings.set('auth.passwordHash', await bcrypt.hash(checkNew(password), 10))
  await settings.sessionSecret({ rotate: true })
  return issue()
}

// 防猜：同一来源连续错 5 次锁 1 分钟（内存里记，重启清零）
const fails = new Map()
export function resetFails() { fails.clear() }

export async function login(password, ip = '') {
  const f = fails.get(ip)
  if (f && f.until > Date.now()) throw new HttpError(429, '错太多次了，1 分钟后再试')
  const hash = await settings.get('auth.passwordHash')
  if (!hash) throw unauthorized('还没设空间口令', { needSetup: true })
  if (!(await bcrypt.compare(String(password ?? ''), hash))) {
    const n = (f?.count || 0) + 1
    fails.set(ip, { count: n >= 5 ? 0 : n, until: n >= 5 ? Date.now() + 60_000 : 0 })
    throw unauthorized('口令不对')
  }
  fails.delete(ip)
  return issue()
}

/** 改口令：旧口令要对；换会话密钥，别的设备要重新输入 */
export async function changePassword(oldPw, newPw) {
  const hash = await settings.get('auth.passwordHash')
  if (hash && !(await bcrypt.compare(String(oldPw ?? ''), hash))) throw badRequest('原口令不对')
  await settings.set('auth.passwordHash', await bcrypt.hash(checkNew(newPw), 10))
  await settings.sessionSecret({ rotate: true })
  return issue()
}

export function readCookie(req, name = COOKIE) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=')
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim())
  }
  return null
}

/** cookie 路径跟着挂载前缀走（平台经 Caddy 转发时带 X-Forwarded-Prefix: /apps/learn） */
export function cookiePath(req) {
  const p = String(req.headers['x-forwarded-prefix'] || '')
  return /^\/[\w/-]*$/.test(p) ? p.replace(/\/$/, '') || '/' : '/'
}

export function setSession(req, res, token) {
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https'
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=${cookiePath(req)}; Max-Age=${SESSION_DAYS * 86400}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`)
}

export function clearSession(req, res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=${cookiePath(req)}; Max-Age=0; HttpOnly; SameSite=Lax`)
}
