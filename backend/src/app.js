// Express 应用（不监听端口：index.js 监听，测试直接 listen(0)）
import fs from 'node:fs'
import path from 'node:path'
import express from 'express'
import { prisma } from './lib/prisma.js'
import { VERSION } from './lib/version.js'
import { mountMcp } from './mcp.js'
import api from './routes/api.js'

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

  // 平台统一登录：v0.2 再接平台用户，现在先占位
  app.get('/sso/callback', (req, res) => res.status(501).json({ code: 501, message: '统一登录 v0.2 接入；v0.1 用空间口令进入（打开应用首页输入口令）' }))

  app.use('/api', api)

  // 前端构建产物（生产环境）；单页应用用 hash 路由，只有 index.html 一个入口
  const STATIC_DIR = process.env.STATIC_DIR && path.resolve(process.env.STATIC_DIR)
  if (STATIC_DIR && fs.existsSync(STATIC_DIR)) {
    app.use('/assets', express.static(path.join(STATIC_DIR, 'assets'), { index: false, maxAge: '7d', immutable: true }))
    app.use('/assets', (req, res) => res.status(404).end())
    app.use(express.static(STATIC_DIR, { index: false }))
    app.get('*', (req, res) => {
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
