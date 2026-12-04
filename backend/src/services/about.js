// 关于页：版本 / 构建时间 / 数据目录 / 库版本 / AI 模型 / Node 版本
import fs from 'node:fs'
import { prisma } from '../lib/prisma.js'
import { paths } from '../lib/env.js'
import { VERSION } from '../lib/version.js'
import * as ai from './ai.js'
import * as settings from './settings.js'

export async function about() {
  const p = paths()
  let migration = null, sqlite = null
  try { migration = (await prisma.$queryRawUnsafe('SELECT migration_name AS name FROM _prisma_migrations WHERE finished_at IS NOT NULL ORDER BY finished_at DESC LIMIT 1'))[0]?.name || null } catch { migration = null }
  try { sqlite = (await prisma.$queryRawUnsafe('SELECT sqlite_version() AS v'))[0]?.v || null } catch { sqlite = null }
  const model = await ai.modelLabel()
  return {
    version: VERSION,
    buildTime: process.env.BUILD_TIME || null,
    startedAt: STARTED,
    dataDir: p.dataDir,
    dbFile: p.dbFile,
    dbSize: fs.existsSync(p.dbFile) ? fs.statSync(p.dbFile).size : 0,
    dbVersion: migration,
    sqlite,
    mediaRoot: await settings.mediaRoot(),
    aiModel: model || '未配置（推荐用规则、追问用固定模板、计划按每天平均）',
    node: process.version
  }
}
const STARTED = new Date().toISOString()
