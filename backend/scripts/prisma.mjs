// 跑 prisma 命令前算好 SQLite 连接串（和 src/lib/env.js 同一套规则），再把参数原样交给 prisma：
//   node scripts/prisma.mjs migrate deploy        （容器启动时）
//   node scripts/prisma.mjs migrate dev --name x  （改 schema.prisma 后，迁移文件要提交）
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { paths } from '../src/lib/env.js'

const require = createRequire(import.meta.url)
const bin = require.resolve('prisma/build/index.js')
// RUST_LOG=warn 之类留在环境里时 prisma 的 schema engine 会直接报 "Schema engine error"，这里去掉
const { RUST_LOG, ...env } = process.env
const r = spawnSync(process.execPath, [bin, ...process.argv.slice(2)], { stdio: 'inherit', env: { ...env, LEARN_DB_URL: paths().dbUrl } })
process.exit(r.status ?? 1)
