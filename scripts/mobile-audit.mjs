#!/usr/bin/env node
// 手机端自动验收：375 宽 + iPhone UA + 触屏（pointer: coarse），逐路由量「横向溢出 / 输入框字号 / 小于 44px 的可点目标」。
// 不依赖 Playwright：直接起本机 Chrome（headless），用 Node 自带 WebSocket 走 CDP。
//
//   cd frontend && npm run audit:mobile                 # 默认：构建到临时目录 + 临时后端 :3021 + 带 /api 反代的静态服务
//   node scripts/mobile-audit.mjs --url https://learn.mm.yihukeji.cn/   # 量一个已经在跑的地址（不构建、不起服务）
//   node scripts/mobile-audit.mjs --shots artifacts/screenshots/v0.2.1  # 顺带出 375 截图（笔记页搜索框聚焦 / 写点什么 / 播放页）
//
// 断言（每条路由）：scrollWidth - innerWidth == 0；页面不含「连不上服务器」；可见 input/textarea/select 计算字号 ≥16；
// 可点元素（button / a / [role=button] / .el-button，正文里的行内链接不算）宽或高 <44 的数量 == 0；
// 同一行左右相邻的可点目标间距 ≥8px。任一不过 → 退出码 1。
// 注意：不要 npm run build 到 frontend/dist —— 本机 :5200 的 serve 直接托管那个目录，构建等于上线。这里一律构建到临时目录。
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const args = process.argv.slice(2)
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined }
const URL_ARG = opt('--url')
const SHOTS = opt('--shots') && path.resolve(opt('--shots'))
const API_PORT = Number(opt('--api-port') || 3021)
const PREFIX = '/apps/learn/' // 和平台一样挂在子路径下，前端相对路径写错会在这里暴露

const ROUTES = [
  { hash: '#/today' },
  { hash: '#/courses' },
  { hash: '#/courses/11' },
  { hash: '#/play/11' },
  { hash: '#/play/11', click: '记笔记', label: '#/play/11 +记笔记' }, // 抽屉里有时间点输入框 + 正文 textarea
  { hash: '#/play/5', label: '#/play/5 (有笔记)' }, // 本节笔记行上的 时间点 / 改 / 删
  { hash: '#/notes' },
  { hash: '#/outputs' },
  { hash: '#/outputs/2' },
  { hash: '#/outputs/2', click: '编辑', label: '#/outputs/2 +编辑' },
  { hash: '#/write/11' },
  { hash: '#/me' },
  { hash: '#/me', click: '每周可投入', label: '#/me +设置抽屉' },
  { hash: '#/about' },
  { hash: '#/help' }
]
const IPHONE_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'

const cleanups = []
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
const log = (...a) => console.error(...a) // 过程信息走 stderr，表格走 stdout

// ---------- 进程 / 服务 ----------
function run(cmd, argv, { cwd, env } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, argv, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
    let out = ''
    p.stdout.on('data', d => { out += d }); p.stderr.on('data', d => { out += d })
    p.on('exit', code => (code === 0 ? resolve(out) : reject(new Error(`${cmd} ${argv.join(' ')} 退出码 ${code}\n${out.slice(-2000)}`))))
  })
}
function startDaemon(cmd, argv, { cwd, env, name }) {
  const p = spawn(cmd, argv, { cwd, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] })
  let out = ''
  p.stdout.on('data', d => { out += d }); p.stderr.on('data', d => { out += d })
  cleanups.push(() => { if (p.exitCode === null) p.kill('SIGTERM') }) // 只杀自己起的这个 PID
  p.output = () => out
  p.on('exit', code => { if (code && code !== 143) log(`[${name}] 退出 ${code}\n${out.slice(-1500)}`) })
  return p
}
async function waitHttp(url, ms = 20000) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    try { const r = await fetch(url); if (r.ok) return } catch { /* 还没起来 */ }
    await sleep(200)
  }
  throw new Error(`等不到 ${url}`)
}
async function portFree(port) {
  return new Promise(resolve => {
    const s = http.createServer().once('error', () => resolve(false)).listen(port, '127.0.0.1', () => s.close(() => resolve(true)))
  })
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' }
/** 静态服务挂在 PREFIX 下；PREFIX + api/health/sso/logout 去掉前缀反代给后端 */
function serveUnderPrefix(dist, apiPort) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://x')
    if (!url.pathname.startsWith(PREFIX)) { res.writeHead(302, { Location: PREFIX }); return res.end() }
    const rest = url.pathname.slice(PREFIX.length - 1) // 保留开头的 /
    if (/^\/(api|health|sso|logout)(\/|$)/.test(rest)) {
      const up = http.request({ host: '127.0.0.1', port: apiPort, method: req.method, path: rest + url.search, headers: { ...req.headers, host: `127.0.0.1:${apiPort}` } }, r => {
        res.writeHead(r.statusCode, r.headers); r.pipe(res)
      })
      up.on('error', () => { res.writeHead(502); res.end() })
      return req.pipe(up)
    }
    const f = path.join(dist, rest === '/' ? 'index.html' : decodeURIComponent(rest))
    if (!f.startsWith(dist) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end() }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' })
    fs.createReadStream(f).pipe(res)
  })
  cleanups.push(() => server.close())
  return new Promise(r => server.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${server.address().port}${PREFIX}`)))
}

// ---------- Chrome + 最小 CDP ----------
function chromePath() {
  const c = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser'].filter(Boolean)
  const hit = c.find(p => fs.existsSync(p))
  if (!hit) throw new Error('找不到 Chrome：设 CHROME_PATH 指向 Chrome / Chromium 可执行文件')
  return hit
}
async function launchChrome() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-audit-chrome-'))
  cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true }))
  startDaemon(chromePath(), ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check',
    '--disable-gpu', '--hide-scrollbars', '--mute-audio', '--autoplay-policy=user-gesture-required', 'about:blank'], { name: 'chrome' })
  const portFile = path.join(dir, 'DevToolsActivePort')
  for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await sleep(100)
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0]
  const page = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page')
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject })
  let seq = 0
  const pending = new Map(), waiters = []
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data)
    if (m.id && pending.has(m.id)) { const { resolve, reject } = pending.get(m.id); pending.delete(m.id); m.error ? reject(new Error(m.error.message)) : resolve(m.result) }
    else if (m.method) for (const w of waiters.filter(w => w.method === m.method)) { waiters.splice(waiters.indexOf(w), 1); w.resolve(m.params) }
  }
  cleanups.unshift(() => ws.close())
  const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })) })
  const once = (method, ms = 15000) => new Promise((resolve, reject) => {
    const w = { method, resolve }; waiters.push(w)
    setTimeout(() => { const i = waiters.indexOf(w); if (i >= 0) { waiters.splice(i, 1); reject(new Error(`等 ${method} 超时`)) } }, ms)
  })
  return { send, once }
}

// ---------- 页面里跑的量法 ----------
// 可点目标：用户给的那段选择器；正文里的行内链接（display:inline 的 a）不算
const MEASURE = `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' }
  const small = [...document.querySelectorAll('button,a,[role=button],.el-button')]
    .filter(e => vis(e) && !(e.tagName === 'A' && getComputedStyle(e).display === 'inline'))
    .map(e => { const r = e.getBoundingClientRect(); return { t: (e.innerText || e.getAttribute('aria-label') || '').trim().replace(/\\s+/g, ' ').slice(0, 10), w: Math.round(r.width), h: Math.round(r.height) } })
    .filter(x => x.h < 44 || x.w < 44)
  // 同一行里左右相邻的两个可点目标，间距 <8px 算「挤」（底部 tab 栏、上下叠的列表行不算）
  const hits = [...document.querySelectorAll('button,a,[role=button],.el-button')]
    .filter(e => vis(e) && !e.closest('.tabbar') && !(e.tagName === 'A' && getComputedStyle(e).display === 'inline'))
    .map(e => ({ e, r: e.getBoundingClientRect() }))
  const tight = []
  for (const a of hits) for (const b of hits) {
    if (a === b || a.r.left > b.r.left || a.e.contains(b.e) || b.e.contains(a.e)) continue
    const vOverlap = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top)
    const gap = b.r.left - a.r.right
    if (vOverlap > Math.min(a.r.height, b.r.height) / 2 && gap < 8 && b.r.left >= a.r.right - 1)
      tight.push({ t: [a.e, b.e].map(e => (e.innerText || e.getAttribute('aria-label') || '?').trim().slice(0, 6)).join('|'), gap: Math.round(gap) })
  }
  const inputs = [...document.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]),textarea,select')]
    .filter(vis).map(e => ({ tag: e.tagName.toLowerCase() + (e.className ? '.' + String(e.className).split(' ')[0] : ''), fs: parseFloat(getComputedStyle(e).fontSize) }))
  const text = document.body.innerText
  return JSON.stringify({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    offline: /连不上服务器|网络不通/.test(text),
    rendered: document.querySelector('#app')?.children.length > 0 && text.trim().length > 0,
    loading: /加载中/.test(text),
    href: location.href,
    coarse: matchMedia('(pointer: coarse)').matches,
    inputs, small, tight
  })
})()`

async function evaluate(cdp, expr) {
  const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
  return r.result.value
}
/** 整页重新加载到这条路由，等内容稳定（innerText 600ms 不变、且没有「加载中」） */
async function open(cdp, base, hash) {
  await cdp.send('Page.navigate', { url: 'about:blank' })
  const loaded = cdp.once('Page.loadEventFired')
  await cdp.send('Page.navigate', { url: base + hash })
  await loaded
  let last = '', stableSince = Date.now()
  const end = Date.now() + 12000
  while (Date.now() < end) {
    const t = await evaluate(cdp, `document.body.innerText`)
    if (t !== last) { last = t; stableSince = Date.now() }
    else if (Date.now() - stableSince > 600 && t.trim() && !/加载中/.test(t)) return
    await sleep(100)
  }
}
async function clickText(cdp, text) {
  const ok = await evaluate(cdp, `(() => {
    const el = [...document.querySelectorAll('button,a,[role=button]')].find(e => (e.innerText || '').trim().startsWith(${JSON.stringify(text)}))
    if (!el) return false
    el.click(); return true
  })()`)
  if (!ok) throw new Error(`页面上找不到「${text}」`)
  await sleep(700) // 抽屉动画
}
async function shot(cdp, file) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' })
  fs.writeFileSync(file, Buffer.from(data, 'base64'))
  log(`  截图 ${path.relative(process.cwd(), file)}`)
}

// ---------- 主流程 ----------
async function main() {
  let base = URL_ARG
  if (base) {
    base = base.endsWith('/') ? base : base + '/'
    log(`量现成地址 ${base}`)
  } else {
    if (!(await portFree(API_PORT))) throw new Error(`:${API_PORT} 被占用（临时后端要用它）；换 --api-port 或先停掉占用它的进程`)
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-audit-'))
    cleanups.push(() => fs.rmSync(tmp, { recursive: true, force: true }))
    const dist = path.join(tmp, 'dist')
    log('构建前端（到临时目录，不碰 frontend/dist）…')
    await run(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'warn'], { cwd: path.join(ROOT, 'frontend') })
    log(`起临时后端 :${API_PORT}（DEV_USER=1，库 = data/learn.db）…`)
    const data = path.join(ROOT, 'data')
    startDaemon(process.execPath, ['src/index.js'], { cwd: path.join(ROOT, 'backend'), name: 'backend', env: { PORT: String(API_PORT), DEV_USER: '1', DATA_DIR: data, MEDIA_ROOT: path.join(data, 'media'), NODE_ENV: 'development', STATIC_DIR: '' } })
    await waitHttp(`http://127.0.0.1:${API_PORT}/health`)
    base = await serveUnderPrefix(dist, API_PORT)
    log(`静态 + 反代 ${base}`)
  }

  const cdp = await launchChrome()
  await cdp.send('Page.enable')
  await cdp.send('Runtime.enable')
  await cdp.send('Network.setUserAgentOverride', { userAgent: IPHONE_UA, platform: 'iPhone' })
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 375, height: 812, deviceScaleFactor: 2, mobile: true })
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 })

  const rows = []
  for (const r of ROUTES) {
    const label = r.label || r.hash
    try {
      await open(cdp, base, r.hash)
      if (r.click) await clickText(cdp, r.click)
      const m = JSON.parse(await evaluate(cdp, MEASURE))
      const minFs = m.inputs.length ? Math.min(...m.inputs.map(i => i.fs)) : null
      const problems = []
      if (!m.coarse) problems.push('pointer 不是 coarse（触屏模拟没生效）')
      if (!m.rendered) problems.push('页面空白')
      if (m.offline) problems.push('出现「连不上服务器 / 网络不通」')
      if (!m.href.startsWith(base)) problems.push(`被跳走了：${m.href}`)
      if (m.overflow !== 0) problems.push(`横向溢出 ${m.overflow}px`)
      if (minFs !== null && minFs < 16) problems.push('输入框字号 <16：' + m.inputs.filter(i => i.fs < 16).map(i => `${i.tag} ${i.fs}px`).join('、'))
      if (m.small.length) problems.push('小目标：' + m.small.map(s => `「${s.t || '?'}」${s.w}×${s.h}`).join('、'))
      if (m.tight.length) problems.push('相邻 <8px：' + m.tight.map(s => `「${s.t}」${s.gap}px`).join('、'))
      rows.push({ label, overflow: m.overflow, fs: minFs === null ? '—' : `${minFs}px`, small: m.small.length, tight: m.tight.length, ok: !problems.length, problems })
    } catch (e) {
      rows.push({ label, overflow: '?', fs: '?', small: '?', tight: '?', ok: false, problems: [e.message] })
    }
  }

  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true })
    await open(cdp, base, '#/notes')
    await evaluate(cdp, `(() => { const w = document.querySelector('.filter .el-select__wrapper, .filter input'); w?.dispatchEvent(new MouseEvent('click', { bubbles: true })); document.querySelector('.filter input')?.focus() })()`)
    await sleep(500)
    await shot(cdp, path.join(SHOTS, '375-notes-focus.png'))
    await open(cdp, base, '#/write/11')
    await evaluate(cdp, `document.querySelector('textarea')?.focus()`)
    await sleep(300)
    await shot(cdp, path.join(SHOTS, '375-write.png'))
    await open(cdp, base, '#/play/11')
    await shot(cdp, path.join(SHOTS, '375-play.png'))
  }

  // ---------- 输出 ----------
  // 终端里中文占两格，按显示宽度补空格才对得齐
  const width = (s) => [...String(s)].reduce((n, c) => n + (/[\u2E80-\uFFEF]/.test(c) ? 2 : 1), 0)
  const pad = (s, n) => String(s) + ' '.repeat(Math.max(0, n - width(s)))
  const w = Math.max(...rows.map(r => width(r.label))) + 1
  const lines = [`手机验收 · 375×812 · iPhone UA · 触屏 · ${base}`, '',
    `${pad('路由', w)}· ${pad('溢出', 6)}· ${pad('输入字号', 9)}· ${pad('小目标数', 9)}· ${pad('相邻<8px', 9)}· 结果`]
  for (const r of rows) {
    lines.push(`${pad(r.label, w)}· ${pad(r.overflow + 'px', 6)}· ${pad(r.fs, 9)}· ${pad(r.small, 9)}· ${pad(r.tight, 9)}· ${r.ok ? 'ok' : 'FAIL'}`)
    for (const p of r.problems) lines.push(`${' '.repeat(w)}  ↳ ${p}`)
  }
  const pass = rows.every(r => r.ok)
  lines.push('', pass ? `PASS（${rows.length} 项）` : `FAIL（${rows.filter(r => !r.ok).length}/${rows.length} 项不过）`)
  console.log(lines.join('\n'))
  return pass
}

let code = 1
try { code = (await main()) ? 0 : 1 } catch (e) { console.error('✗ ' + e.message); code = 2 }
for (const c of cleanups.reverse()) { try { await c() } catch { /* 收尾不报错 */ } }
process.exit(code)
