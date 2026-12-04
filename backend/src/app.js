// Express 应用（不监听端口：index.js 监听，测试直接 listen(0)）
import fs from 'node:fs'
import path from 'node:path'
import express from 'express'
import { prisma } from './lib/prisma.js'
import { VERSION } from './lib/version.js'
import { mountMcp } from './mcp.js'
import api from './routes/api.js'
import * as auth from './services/auth.js'
import { ws } from './lib/platform.js'

export function createApp() {
  const app = express()
  app.set('trust proxy', true)
  app.disable('x-powered-by')

  // 健康检查：平台据此判断应用是否正常（免登录）
  app.get('/health', async (req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`
      res.json({ ok: true, version: VERSION })
    } catch {
      res.status(503).json({ ok: false, error: '数据库打不开' })
    }
  })

  // sendBeacon（离开页时上报进度）发的是 text/plain，一起按 JSON 解析
  app.use(express.json({ limit: '1mb', type: ['application/json', 'text/plain'] }))
  mountMcp(app)

  // 以虎 One 统一登录（services/auth.js）：没登录跳平台授权，回调换人、写本应用会话；/logout 清会话并让平台也退出
  app.get('/sso/login', auth.ssoLogin)
  app.get('/sso/callback', auth.ssoCallback)
  app.get('/logout', auth.logout)

  app.use('/api', auth.requireLogin, api)

  // 前端构建产物（生产环境）；单页应用用 hash 路由，只有 index.html 一个入口
  const STATIC_DIR = process.env.STATIC_DIR && path.resolve(process.env.STATIC_DIR)
  if (STATIC_DIR && fs.existsSync(STATIC_DIR)) {
    app.use('/assets', express.static(path.join(STATIC_DIR, 'assets'), { index: false, maxAge: '7d', immutable: true }))
    app.use('/assets', (req, res) => res.status(404).end())
    app.use(express.static(STATIC_DIR, { index: false }))
    app.get('*', (req, res) => {
      // 页面入口：接了平台又没登录 → 302 去授权（浏览器带着 #/xxx 走完一圈，回来还是原来那页）
      if (ws.enabled && !auth.currentUser(req)) return ws.beginLogin(req, res, '/')
      res.setHeader('Cache-Control', 'no-cache')
      res.sendFile(path.join(STATIC_DIR, 'index.html'))
    })
  }

  app.use((err, req, res, next) => {
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ code: 400, message: '请求体不是合法 JSON' })
    console.error('[learn]', req.method, req.originalUrl, err)
    res.status(500).json({ code: 500, message: '服务器出错了，请稍后再试' })
  })
  return app
}
