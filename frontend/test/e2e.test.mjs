// 前端测试：构建产物（dist）+ 假接口（page.route），真浏览器（Playwright Chromium）里跑。
//   npm run build && npm test
// 覆盖：登录守卫跳 sso/login、本地开发提示条、今天页「本周进度 / 最近笔记」有数据 / 没数据、375 首屏像素与可点数、
//       播放页主次按钮与「第 1/3 节 · 已听 62%」、我的页计划紧凑列表、没有任何密码框
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'

const DIST = path.resolve(import.meta.dirname, '../dist')
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' }
let server, base, browser

before(async () => {
  assert.ok(fs.existsSync(path.join(DIST, 'index.html')), '先 npm run build')
  server = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    const f = path.join(DIST, p === '/' ? 'index.html' : p)
    if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end() }
    res.setHeader('Content-Type', TYPES[path.extname(f)] || 'application/octet-stream')
    fs.createReadStream(f).pipe(res)
  }).listen(0, '127.0.0.1')
  await new Promise(r => server.once('listening', r))
  base = `http://127.0.0.1:${server.address().port}`
  browser = await chromium.launch()
})
after(async () => { await browser?.close(); server?.close() })

// ---- 假数据 ----
const ME = (devMode = true) => ({ user: { id: 1, name: devMode ? '本地开发用户' : '陈月婷', platformId: devMode ? null : 96 }, devMode, features: { qiniu: false } })
const WEEK = ['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']
const TODAY_FULL = {
  today: '2026-12-04',
  continue: { lessonId: 2, title: '02 一对一沟通', courseId: 1, courseTitle: '管理入门', mediaType: 'audio', positionSec: 300, durationSec: 900, kind: 'resume' },
  stats: { todayMinutes: 35, streak: 4, weekCompleted: 2 },
  recommend: { lessonId: 3, title: '03 复盘', courseId: 1, courseTitle: '管理入门', mediaType: 'audio', positionSec: 0, durationSec: 600, rule: 'next', reason: '《管理入门》的下一节', by: 'template' },
  week: {
    days: WEEK.map((date, i) => ({ date, minutes: [40, 10, 0, 31, 35, 0, 0][i], reached: [true, false, false, true, true, false, false][i], today: i === 4, future: i > 4 })),
    minutes: 116, targetMinutes: 210, goalPerDay: 30
  },
  recentNotes: [
    { id: 9, lessonId: 2, atSec: 125, courseTitle: '管理入门', head: '一对一先问对方最近最卡的一件事，再说自己的…' },
    { id: 8, lessonId: 1, atSec: 61, courseTitle: '管理入门', head: '目标要能量化' },
    { id: 7, lessonId: 5, atSec: 5, courseTitle: '写作基本功', head: '先想清楚再写' }
  ],
  empty: false, allDone: false
}
const TODAY_EMPTY = {
  today: '2026-12-04',
  continue: null, stats: { todayMinutes: 0, streak: 0, weekCompleted: 0 }, recommend: null,
  week: { days: WEEK.map((date, i) => ({ date, minutes: 0, reached: false, today: i === 4, future: i > 4 })), minutes: 0, targetMinutes: 210, goalPerDay: 30 },
  recentNotes: [], empty: true, allDone: false
}
const LESSON = {
  id: 2, title: '02 一对一沟通', mediaType: 'audio', durationSec: 1000, positionSec: 620, completedAt: null, nextId: 3,
  course: { id: 1, title: '管理入门' },
  lessons: [{ id: 1, title: '01 目标', durationSec: 600, completedAt: '2026-12-01' }, { id: 2, title: '02 一对一沟通', durationSec: 1000 }, { id: 3, title: '03 复盘', durationSec: 600 }]
}
const PLAN = {
  id: 1, weekStart: '2026-11-30', targetMinutes: 210, by: 'rule', today: '2026-12-04',
  days: WEEK.map((_, i) => ({ date: `2026-12-${String(4 + i).padStart(2, '0')}`, minutes: i === 0 || i === 2 ? 25 : 0, items: i === 0 || i === 2 ? [{ lessonId: 3, title: '03 复盘', minutes: 10 }, { lessonId: 4, title: '04', minutes: 15 }] : [] }))
}

/** 开一页：mobile 375 / 768 / 1440；api 是 { 'GET me': data | { status } } */
async function open(hash, api, { width = 375, height = 812 } = {}) {
  const page = await browser.newPage({ viewport: { width, height } })
  const hits = []
  await page.route('**/api/**', (route) => {
    const u = new URL(route.request().url())
    const key = `${route.request().method()} ${u.pathname.replace(/^.*\/api\//, '')}`
    hits.push(key)
    const v = api[key]
    if (v?.status) return route.fulfill({ status: v.status, contentType: 'application/json', body: JSON.stringify(v.body) })
    if (v === undefined) return route.fulfill({ status: 404, contentType: 'application/json', body: JSON.stringify({ code: 404, message: 'mock 没有' }) })
    return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ code: 0, data: v }) })
  })
  await page.route('**/sso/login**', (route) => route.fulfill({ contentType: 'text/html', body: '<p id="sso">平台授权页（假）</p>' }))
  await page.route('**/health', (route) => route.fulfill({ contentType: 'application/json', body: '{"ok":true,"version":"0.2.0"}' }))
  await page.goto(`${base}/#${hash}`)
  return { page, hits }
}
const clickables = (page) => page.$$eval('a, button, [role="button"], input, textarea, select', (els) => els.filter(e => {
  const r = e.getBoundingClientRect(), s = getComputedStyle(e)
  return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'
}).map(e => ({ text: e.textContent.trim().slice(0, 20), h: Math.round(e.getBoundingClientRect().height) })))

test('守卫：没会话（api/me 401）→ 整页跳 sso/login，带上原来那页', async () => {
  const { page } = await open('/notes', { 'GET me': { status: 401, body: { code: 401, needLogin: true } } })
  await page.waitForSelector('#sso')
  const u = new URL(page.url())
  assert.equal(u.pathname, '/sso/login', '相对路径：挂在 /apps/learn/ 下会是 /apps/learn/sso/login')
  assert.equal(u.searchParams.get('next'), '/#/notes')
  await page.close()
})

test('守卫：接口中途 401（会话过期）也跳 sso/login', async () => {
  const { page } = await open('/today', { 'GET me': ME(false), 'GET today': { status: 401, body: { code: 401, needLogin: true } } })
  await page.waitForSelector('#sso')
  assert.equal(new URL(page.url()).searchParams.get('next'), '/#/today')
  await page.close()
})

test('本地开发模式：顶部 32px 提示条；接了平台（devMode=false）没有', async () => {
  let { page } = await open('/today', { 'GET me': ME(true), 'GET today': TODAY_FULL })
  const bar = await page.waitForSelector('.dev-bar')
  assert.equal(await bar.textContent(), '本地开发模式 · 未接平台登录')
  assert.equal(Math.round((await bar.boundingBox()).height), 32)
  assert.equal(Math.round((await bar.boundingBox()).y), 0)
  await page.close()
  ;({ page } = await open('/today', { 'GET me': ME(false), 'GET today': TODAY_FULL }))
  await page.waitForSelector('[data-block="week"]')
  assert.equal(await page.$('.dev-bar'), null)
  await page.close()
})

test('今天页（有数据）：本周 7 段，达标主色、未达标边框色，今天 2px 描边；最近笔记 3 条一行一条，点了回到那个时间', async () => {
  const { page } = await open('/today', { 'GET me': ME(true), 'GET today': TODAY_FULL })
  await page.waitForSelector('[data-block="week"]')
  // 顺序固定：今日推荐 → 本周进度 → 最近笔记
  const order = await page.$$eval('.section-head h2', hs => hs.map(h => h.textContent.trim()))
  assert.deepEqual(order, ['今日推荐', '本周进度', '最近笔记'])
  assert.equal((await page.textContent('[data-block="week"] .section-head .num')).trim(), '本周 116 分钟 / 目标 210 分钟')
  assert.match(await page.textContent('.head h1'), /12月4日 周五/, '页头日期用服务端的学习日，和描边那天一致')
  const segs = await page.$$eval('.days .seg', (els) => {
    const css = getComputedStyle(document.documentElement)
    const color = (v) => { const d = document.createElement('i'); d.style.color = css.getPropertyValue(v); document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c }
    const primary = color('--yh-primary'), border = color('--yh-border')
    return els.map(e => { const s = getComputedStyle(e); return { h: e.getBoundingClientRect().height, bg: s.backgroundColor === primary ? 'primary' : s.backgroundColor === border ? 'border' : s.backgroundColor, outline: s.outlineStyle === 'solid' ? s.outlineWidth : '' } })
  })
  assert.equal(segs.length, 7)
  assert.ok(segs.every(s => s.h === 8), '条高 8px')
  assert.deepEqual(segs.map(s => s.bg), ['primary', 'border', 'border', 'primary', 'primary', 'border', 'border'])
  assert.deepEqual(segs.map(s => s.outline), ['', '', '', '', '2px', '', ''], '只有今天（周五）有描边')
  assert.deepEqual(await page.$$eval('.days .dlabel', els => els.map(e => e.textContent)), ['一', '二', '三', '四', '五', '六', '日'])

  const notes = await page.$$eval('.note .main', els => els.map(e => e.textContent.trim()))
  assert.deepEqual(notes, ['02:05 · 管理入门 · 一对一先问对方最近最卡的一件事，再说自己的…', '01:01 · 管理入门 · 目标要能量化', '00:05 · 写作基本功 · 先想清楚再写'])
  for (const h of await page.$$eval('.note', els => els.map(e => e.getBoundingClientRect().height))) assert.ok(h >= 44)
  assert.equal((await page.textContent('[data-block="notes"] .text-link')).trim(), '全部笔记 →')
  await page.click('.note >> nth=0')
  await page.waitForFunction(() => location.hash.startsWith('#/play/2'))
  assert.equal(new URL(page.url()).hash, '#/play/2?t=125')
  await page.close()
})

test('今天页（没数据）：7 段全是边框色、只描今天；最近笔记给一句空状态，「全部笔记 →」还在', async () => {
  const { page } = await open('/today', { 'GET me': ME(true), 'GET today': TODAY_EMPTY })
  await page.waitForSelector('[data-block="week"]')
  assert.equal((await page.textContent('[data-block="week"] .section-head .num')).trim(), '本周 0 分钟 / 目标 210 分钟')
  assert.equal(await page.$$eval('.days .day.ok', e => e.length), 0)
  assert.equal(await page.$$eval('.days .day.today', e => e.length), 1)
  assert.equal(await page.$$eval('.note', e => e.length), 0)
  assert.match(await page.textContent('[data-block="notes"] .none'), /还没有笔记/)
  assert.ok(await page.$('[data-block="notes"] .text-link'))
  await page.close()
})

test('375 首屏：第一条内容（继续学习卡）底边 ≤480px（含本地开发提示条）；可点元素 ≤12 且都 ≥44px', async () => {
  for (const [name, data] of [['有数据', TODAY_FULL], ['没数据', TODAY_EMPTY]]) {
    const { page } = await open('/today', { 'GET me': ME(true), 'GET today': data })
    await page.waitForSelector('[data-block="week"]')
    const card = await (await page.$('.cont')).boundingBox()
    assert.ok(card.y + card.height <= 480, `${name}：第一条内容到 ${Math.round(card.y + card.height)}px`)
    const cs = await clickables(page)
    assert.ok(cs.length <= 12, `${name}：可点 ${cs.length} 个 ${JSON.stringify(cs.map(c => c.text))}`)
    for (const c of cs) assert.ok(c.h >= 44, `${name}：「${c.text}」只有 ${c.h}px 高`)
    await page.close()
  }
})

test('播放页：标题下「第 2/3 节 · 已听 62%」；记笔记主色底、听完了是描边次按钮', async () => {
  const { page } = await open('/play/2', { 'GET me': ME(true), [`GET lessons/2`]: LESSON, 'GET notes': [] })
  const meta = await page.waitForSelector('[data-test="lesson-meta"]')
  assert.equal((await meta.textContent()).trim(), '第 2/3 节 · 已听 62%')
  const btn = await page.$$eval('.actions .el-button', els => els.map(e => ({ t: e.textContent.trim(), bg: getComputedStyle(e).backgroundColor, border: getComputedStyle(e).borderColor })))
  const tok = await page.evaluate(() => {
    const color = (v) => { const d = document.createElement('i'); d.style.color = getComputedStyle(document.documentElement).getPropertyValue(v); document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c }
    return { primary: color('--yh-primary'), card: color('--yh-card'), strong: color('--yh-border-strong') }
  })
  assert.deepEqual(btn.map(b => b.t), ['记笔记', '听完了'])
  assert.equal(btn[0].bg, tok.primary, '记笔记：主色底')
  assert.equal(btn[1].bg, tok.card, '听完了：白底')
  assert.equal(btn[1].border, tok.strong, '听完了：描边')
  await page.close()
})

test('我的页：本周计划只列有安排的天「4 日 周五 · 2 节」；没有口令项、没有七牛块、整个应用没有密码框', async () => {
  const { page } = await open('/me', {
    'GET me': ME(false), 'GET stats': { weekMinutes: 116, streak: 4, completedLessons: 3, outputs: 3, todayMinutes: 35, totalMinutes: 300, notes: 5, weekCompleted: 2 },
    'GET settings': { mediaRoot: '', mediaRootDefault: '/data/media', mediaRootEffective: '/data/media', mediaRootExists: true, weeklyMinutes: 210, qiniu: null },
    'GET plan': PLAN
  })
  await page.waitForSelector('.plan-list')
  const rows = await page.$$eval('.plan-list li', els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim()))
  assert.deepEqual(rows, ['4 日 周五 · 2 节今天', '6 日 周日 · 2 节'])
  const text = await page.textContent('body')
  assert.doesNotMatch(text, /口令|七牛|休息/)
  assert.match(text, /退出登录/)
  assert.equal(await page.$$eval('input[type="password"]', e => e.length), 0)
  await page.close()
})
