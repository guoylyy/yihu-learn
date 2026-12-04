// 集成测试的公共部分：每个测试文件一个临时数据目录（SQLite 库 + 媒体目录），迁移好、起好服务
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const backend = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** 在媒体目录里放一个假的媒体文件（内容随便，扫描只看扩展名和大小） */
export function putFile(root, rel, bytes = 4096) {
  const f = path.join(root, rel)
  fs.mkdirSync(path.dirname(f), { recursive: true })
  fs.writeFileSync(f, Buffer.alloc(bytes, 7))
  return f
}

const PLATFORM_ENV = ['YH_CLIENT_ID', 'YH_CLIENT_SECRET', 'YH_APP_URL', 'YH_API_URL', 'YH_WEB_URL', 'YH_APP_ID', 'YH_BASE_PATH', 'DEV_USER', 'FEATURE_QINIU']

/**
 * 准备环境并起服务。必须在 import 任何 src/ 模块之前调用（库路径、平台配置在模块加载时定下来）
 *   boot()                     本地开发模式（DEV_USER=1，没接平台）：接口直接可用，大多数测试用这个
 *   boot({ env: { ... } })     自己定环境变量（如接平台：YH_CLIENT_ID / YH_CLIENT_SECRET / YH_APP_URL / YH_API_URL）
 * @returns {{ base, media, dir, call, prisma, setCookie, getCookie, close }}
 */
export async function boot({ env: extra = { DEV_USER: '1' } } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-test-'))
  const media = path.join(dir, 'media')
  fs.mkdirSync(media)
  process.env.DATA_DIR = dir
  process.env.MEDIA_ROOT = media
  delete process.env.LEARN_DB_URL
  for (const k of PLATFORM_ENV) delete process.env[k]
  Object.assign(process.env, extra)
  const { RUST_LOG, ...env } = process.env
  execFileSync(process.execPath, ['scripts/prisma.mjs', 'migrate', 'deploy'], { cwd: backend, env, stdio: 'pipe' })
  const { createApp } = await import('../src/app.js')
  const { prisma } = await import('../src/lib/prisma.js')
  const server = createApp().listen(0)
  await new Promise(r => server.once('listening', r))
  const base = `http://127.0.0.1:${server.address().port}`
  let cookie = ''
  /** call('GET', '/api/x') / call('POST', '/api/x', body, { headers, raw }) → { status, body, headers }。不跟随跳转，302 原样给出 */
  async function call(method, url, body, { headers = {}, raw = false, noCookie = false } = {}) {
    const r = await fetch(base + url, {
      method,
      redirect: 'manual',
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie && !noCookie ? { Cookie: cookie } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined
    })
    if (!noCookie) cookie = mergeCookies(cookie, r.headers.getSetCookie())
    const text = Buffer.from(await r.arrayBuffer())
    let out = text
    if (!raw) { try { out = JSON.parse(text.toString('utf8')) } catch { out = text.toString('utf8') } }
    return { status: r.status, body: out, headers: r.headers }
  }
  return {
    base, media, dir, call, prisma,
    setCookie: (c) => { cookie = c },
    getCookie: () => cookie,
    async close() {
      server.close()
      await prisma.$disconnect()
      fs.rmSync(dir, { recursive: true, force: true })
    }
  }
}

/** 浏览器式合并 Set-Cookie：同名覆盖，Max-Age=0 删除 */
function mergeCookies(jar, sets) {
  const m = new Map(String(jar || '').split('; ').filter(Boolean).map(kv => [kv.split('=')[0], kv]))
  for (const sc of sets || []) {
    const kv = sc.split(';')[0]
    const name = kv.split('=')[0]
    if (/max-age=0/i.test(sc)) m.delete(name)
    else m.set(name, kv)
  }
  return [...m.values()].join('; ')
}

/**
 * 假的以虎 One（只实现统一登录用到的 /api/sso/token）：code → 用户。
 * users: { [code]: { id, name } }；返回 { url, close, calls }
 */
export async function fakePlatform(users) {
  const http = await import('node:http')
  const calls = []
  const server = http.createServer((req, res) => {
    let raw = ''
    req.on('data', (c) => { raw += c })
    req.on('end', () => {
      const body = raw ? JSON.parse(raw) : {}
      calls.push({ method: req.method, url: req.url, auth: req.headers.authorization, body })
      res.setHeader('Content-Type', 'application/json')
      if (req.url === '/api/sso/token' && req.method === 'POST') {
        const u = users[body.code]
        if (!u) return res.end(JSON.stringify({ code: 4001, message: 'code 无效或已过期' }))
        return res.end(JSON.stringify({ code: 0, data: { access_token: 'tok', token_type: 'Bearer', expires_in: 7200, user: u } }))
      }
      res.statusCode = 404
      res.end(JSON.stringify({ code: 404, message: 'not found' }))
    })
  })
  server.listen(0)
  await new Promise(r => server.once('listening', r))
  return { url: `http://127.0.0.1:${server.address().port}`, calls, close: () => server.close() }
}
