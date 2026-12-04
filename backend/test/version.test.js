import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { VERSION } from '../src/lib/version.js'

const read = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), 'utf8'))

test('版本号：VERSION / yh-app.json / 前后端 package.json 一致，CHANGELOG 有这个版本', () => {
  assert.match(VERSION, /^\d+\.\d+\.\d+$/)
  assert.equal(fs.readFileSync(new URL('../../VERSION', import.meta.url), 'utf8').trim(), VERSION, 'VERSION 和后端不一致：用 ./bump-version.sh 改')
  assert.equal(read('../../frontend/package.json').version, VERSION, '前端版本和后端不一致：用 ./bump-version.sh 改')
  assert.equal(read('../package-lock.json').version, VERSION)
  assert.equal(read('../../yh-app.json').version, VERSION, 'yh-app.json 版本和后端不一致：用 ./bump-version.sh 改')
  const log = fs.readFileSync(new URL('../../CHANGELOG.md', import.meta.url), 'utf8')
  assert.ok(log.includes(`## ${VERSION} `), `CHANGELOG.md 里没有 ${VERSION} 的说明`)
  assert.ok(!log.includes('（在这里写这个版本的变化'), 'CHANGELOG.md 里还有没填的说明')
})

test('清单：code=learn、端口 3020、健康检查 /health、MCP /mcp、手动发布', () => {
  const m = read('../../yh-app.json')
  assert.equal(m.code, 'learn')
  assert.equal(m.port, 3020)
  assert.equal(m.health, '/health')
  assert.equal(m.mcp, '/mcp')
  assert.equal(m.ui.responsive, true)
  // deploy 可以带 mounts（media 挂载是正常运行配置），只锁发布分支和方式
  assert.equal(m.deploy.branch, 'release')
  assert.equal(m.deploy.mode, 'manual')
})
