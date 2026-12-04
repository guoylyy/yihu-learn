import { createApp } from './app.js'
import { VERSION } from './lib/version.js'
import { paths } from './lib/env.js'
import * as library from './services/library.js'
import { ws, devMode } from './lib/platform.js'
import { features } from './lib/features.js'

async function main() {
  const app = createApp()
  // 启动时扫一遍媒体目录（之后在「课程」页点「重新扫描」）
  const r = await library.scan().catch((e) => { console.warn('[learn] 扫描媒体目录失败', e.message); return null })
  const port = Number(process.env.PORT) || 3020
  const login = ws.enabled ? '统一登录' : devMode() ? '本地开发模式（DEV_USER=1，未接平台登录）' : '未接平台登录（缺 YH_CLIENT_ID 等），接口都会 401'
  app.listen(port, () => console.log(`[learn] v${VERSION} listening on :${port} · ${login} · 数据 ${paths().dataDir}${r ? ` · 媒体 ${r.root}（${r.courses} 门课 ${r.lessons} 节）` : ''}${features().qiniu ? ' · 七牛已开' : ''}`))
}

main().catch((e) => {
  console.error('[learn] 启动失败', e)
  process.exit(1)
})
