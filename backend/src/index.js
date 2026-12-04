import { createApp } from './app.js'
import { VERSION } from './lib/version.js'
import { paths } from './lib/env.js'
import * as library from './services/library.js'

async function main() {
  const app = createApp()
  // 启动时扫一遍媒体目录（之后在「课程」页点「重新扫描」）
  const r = await library.scan().catch((e) => { console.warn('[learn] 扫描媒体目录失败', e.message); return null })
  const port = Number(process.env.PORT) || 3020
  app.listen(port, () => console.log(`[learn] v${VERSION} listening on :${port} · 数据 ${paths().dataDir}${r ? ` · 媒体 ${r.root}（${r.courses} 门课 ${r.lessons} 节）` : ''}`))
}

main().catch((e) => {
  console.error('[learn] 启动失败', e)
  process.exit(1)
})
