// 路径和连接串：数据目录（SQLite 库、默认媒体目录）只在这里算。别处要用就调 paths()
// 平台因为清单 database=true 会注入 DATABASE_URL（MySQL），本应用不用它
import 'dotenv/config'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const backendDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

export function paths() {
  const dataDir = path.resolve(backendDir, process.env.DATA_DIR || (process.env.NODE_ENV === 'production' ? '/data' : '../data'))
  fs.mkdirSync(dataDir, { recursive: true })
  const dbFile = path.join(dataDir, 'learn.db')
  return {
    dataDir,
    dbFile,
    dbUrl: process.env.LEARN_DB_URL || `file:${dbFile}`,
    mediaRoot: path.resolve(backendDir, process.env.MEDIA_ROOT || path.join(dataDir, 'media'))
  }
}

process.env.LEARN_DB_URL ||= paths().dbUrl
