// 设置都在 Setting 表（key/value 字符串），不写 .env。前端看到的是 publicSettings（密钥只说有没有）
import crypto from 'node:crypto'
import fs from 'node:fs'
import { prisma } from '../lib/prisma.js'
import { paths } from '../lib/env.js'
import { badRequest } from '../lib/http.js'
import { DEFAULT_TZ } from '../lib/dates.js'

export const DEFAULTS = {
  mediaRoot: '',
  weeklyMinutes: '210',
  timezone: DEFAULT_TZ,
  'qiniu.accessKey': '', 'qiniu.secretKey': '', 'qiniu.bucket': '', 'qiniu.domain': '', 'qiniu.private': '1',
  // AI 通道（OpenAI 兼容接口）：v0.1 没有界面，留着接口位；v0.3 接平台模型
  'ai.baseUrl': '', 'ai.apiKey': '', 'ai.model': ''
}

export async function getAll() {
  const rows = await prisma.setting.findMany()
  const s = { ...DEFAULTS }
  for (const r of rows) s[r.key] = r.value
  return s
}

export async function get(key) {
  const r = await prisma.setting.findUnique({ where: { key } })
  return r ? r.value : DEFAULTS[key] ?? null
}

export async function set(key, value) {
  await prisma.setting.upsert({ where: { key }, create: { key, value: String(value) }, update: { value: String(value) } })
}

/** 生效的媒体目录：设置 > 环境变量 MEDIA_ROOT > DATA_DIR/media */
export async function mediaRoot() {
  return (await get('mediaRoot')) || paths().mediaRoot
}

export async function timezone() {
  return (await get('timezone')) || DEFAULT_TZ
}

export async function publicSettings() {
  const s = await getAll()
  const root = s.mediaRoot || paths().mediaRoot
  return {
    mediaRoot: s.mediaRoot,
    mediaRootDefault: paths().mediaRoot,
    mediaRootEffective: root,
    mediaRootExists: fs.existsSync(root),
    weeklyMinutes: Number(s.weeklyMinutes) || 0,
    qiniu: { accessKey: s['qiniu.accessKey'], bucket: s['qiniu.bucket'], domain: s['qiniu.domain'], private: s['qiniu.private'] !== '0', hasSecret: !!s['qiniu.secretKey'] }
  }
}

/** 改设置：只认这几项；七牛 SK 留空 = 不改 */
export async function update(body = {}) {
  if (body.mediaRoot !== undefined) {
    const v = String(body.mediaRoot || '').trim()
    if (v && !v.startsWith('/')) throw badRequest('媒体目录要写绝对路径（如 /data/media），留空用默认')
    await set('mediaRoot', v)
  }
  if (body.weeklyMinutes !== undefined) {
    const n = Math.round(Number(body.weeklyMinutes))
    if (!Number.isFinite(n) || n < 10 || n > 6000) throw badRequest('每周可投入时长填 10 ~ 6000 分钟')
    await set('weeklyMinutes', n)
  }
  if (body.qiniu) {
    const q = body.qiniu
    const clean = (v, n = 200) => String(v ?? '').trim().slice(0, n)
    if (q.accessKey !== undefined) await set('qiniu.accessKey', clean(q.accessKey))
    if (q.secretKey) await set('qiniu.secretKey', clean(q.secretKey))
    if (q.clearSecret) await set('qiniu.secretKey', '')
    if (q.bucket !== undefined) await set('qiniu.bucket', clean(q.bucket, 64))
    if (q.domain !== undefined) {
      const d = clean(q.domain).replace(/\/+$/, '')
      if (d && !/^https?:\/\/[^\s/]+$/.test(d)) throw badRequest('域名写成 https://cdn.example.com 这样（带协议，不带路径）')
      await set('qiniu.domain', d)
    }
    if (q.private !== undefined) await set('qiniu.private', q.private ? '1' : '0')
  }
  return publicSettings()
}

/** 会话签名用的密钥：第一次用时生成，存库；改口令时换掉（其他设备上的会话随之失效） */
export async function sessionSecret({ rotate = false } = {}) {
  let v = rotate ? null : await get('auth.sessionSecret')
  if (!v) { v = crypto.randomBytes(32).toString('base64url'); await set('auth.sessionSecret', v) }
  return v
}
