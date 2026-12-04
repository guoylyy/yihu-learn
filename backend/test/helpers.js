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

/**
 * 准备环境并起服务。必须在 import 任何 src/ 模块之前调用（库路径在模块加载时定下来）
 * @returns {{ base, media, call, login, close, prisma, mods }}
 */
export async function boot({ password = 'test-pass', setup = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-test-'))
  const media = path.join(dir, 'media')
  fs.mkdirSync(media)
  process.env.DATA_DIR = dir
  process.env.MEDIA_ROOT = media
  delete process.env.LEARN_DB_URL
  delete process.env.YH_CLIENT_ID
  const { RUST_LOG, ...env } = process.env
  execFileSync(process.execPath, ['scripts/prisma.mjs', 'migrate', 'deploy'], { cwd: backend, env, stdio: 'pipe' })
  const { createApp } = await import('../src/app.js')
  const { prisma } = await import('../src/lib/prisma.js')
  const server = createApp().listen(0)
  await new Promise(r => server.once('listening', r))
  const base = `http://127.0.0.1:${server.address().port}`
  let cookie = ''
  /** call('GET', '/api/x') / call('POST', '/api/x', body, { headers, raw }) → { status, body, headers } */
  async function call(method, url, body, { headers = {}, raw = false, noCookie = false } = {}) {
    const r = await fetch(base + url, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(cookie && !noCookie ? { Cookie: cookie } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined
    })
    const set = r.headers.get('set-cookie')
    if (set && !noCookie) cookie = set.split(';')[0]
    const out = raw ? Buffer.from(await r.arrayBuffer()) : await r.json().catch(() => null)
    return { status: r.status, body: out, headers: r.headers }
  }
  if (setup) {
    const r = await call('POST', '/api/auth/setup', { password })
    if (r.status !== 200) throw new Error(`设口令失败 ${JSON.stringify(r.body)}`)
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
