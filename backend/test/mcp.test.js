// MCP：无状态 JSON-RPC，Bearer 鉴权
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import { boot, putFile } from './helpers.js'

let t, a
before(async () => {
  t = await boot()
  putFile(t.media, '管理入门/01 目标.m4a')
  await t.call('POST', '/api/library/scan')
  a = await t.prisma.lesson.findFirst()
})
after(() => t.close())

const rpc = (method, params, token = 'dev-token') => fetch(`${t.base}/mcp`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })
}).then(async r => ({ status: r.status, type: r.headers.get('content-type'), body: await r.json() }))

test('没带 Bearer：401', async () => {
  const r = await rpc('tools/list', {}, null)
  assert.equal(r.status, 401)
  assert.equal(r.body.error.code, -32001)
})

test('initialize：只回 JSON，带 serverInfo 和 tools 能力', async () => {
  const r = await rpc('initialize', { protocolVersion: '2025-06-18' })
  assert.equal(r.status, 200)
  assert.match(r.type, /application\/json/)
  assert.equal(r.body.result.serverInfo.name, 'learn')
  assert.ok(r.body.result.capabilities.tools)
})

test('tools/list：5 个工具，动宾 snake_case，只读的标 readOnlyHint', async () => {
  const r = await rpc('tools/list', {})
  const tools = r.body.result.tools
  assert.deepEqual(tools.map(x => x.name).sort(), ['get_today_plan', 'list_courses', 'mark_lesson_done', 'save_note', 'search_notes'])
  for (const x of tools) {
    assert.match(x.name, /^[a-z]+(_[a-z]+)+$/)
    assert.match(x.description, /什么时候用/)
    assert.equal(x.run, undefined)
  }
  const ro = tools.filter(x => x.annotations?.readOnlyHint).map(x => x.name).sort()
  assert.deepEqual(ro, ['get_today_plan', 'list_courses', 'search_notes'])
  assert.ok(tools.find(x => x.name === 'save_note').inputSchema.required.includes('dedupe_key'))
})

test('tools/call：save_note 按 dedupe_key 只存一次，search_notes 搜得到', async () => {
  const args = { lesson_id: a.id, at: '01:05', body: 'OKR 不是 KPI', dedupe_key: 'conv-1#1' }
  let r = await rpc('tools/call', { name: 'save_note', arguments: args })
  assert.equal(r.body.result.isError, undefined)
  assert.equal(r.body.result.structuredContent.at, '01:05')
  assert.equal(r.body.result.structuredContent.deduped, false)
  r = await rpc('tools/call', { name: 'save_note', arguments: args })
  assert.equal(r.body.result.structuredContent.deduped, true)
  assert.equal(await t.prisma.note.count(), 1)
  r = await rpc('tools/call', { name: 'search_notes', arguments: { keyword: 'OKR' } })
  assert.equal(r.body.result.structuredContent.notes.length, 1)
  r = await rpc('tools/call', { name: 'mark_lesson_done', arguments: { lesson_title: '01 目标' } })
  assert.equal(r.body.result.structuredContent.justCompleted, true)
  r = await rpc('tools/call', { name: 'list_courses', arguments: { with_lessons: true } })
  assert.equal(r.body.result.structuredContent.courses[0].completed, 1)
  r = await rpc('tools/call', { name: 'get_today_plan', arguments: {} })
  assert.ok(r.body.result.structuredContent.stats)
  r = await rpc('tools/call', { name: 'save_note', arguments: { lesson_id: a.id, body: 'x' } })
  assert.equal(r.body.result.isError, true, '没带 dedupe_key')
})
