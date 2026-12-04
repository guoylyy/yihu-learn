// 本地媒体：扫描目录结构、认扩展名、从文件头读时长。纯函数 + 只读文件，写库在 services/library.js
import fs from 'node:fs'
import path from 'node:path'

export const MEDIA_TYPES = {
  '.m4a': { mediaType: 'audio', mime: 'audio/mp4' },
  '.mp3': { mediaType: 'audio', mime: 'audio/mpeg' },
  '.mp4': { mediaType: 'video', mime: 'video/mp4' },
  // iOS Safari 认 video/mp4 比认 x-m4v 稳
  '.m4v': { mediaType: 'video', mime: 'video/mp4' },
  '.mov': { mediaType: 'video', mime: 'video/quicktime' }
}
const COVERS = ['cover.jpg', 'cover.jpeg', 'cover.png', 'cover.webp', '封面.jpg', '封面.png']
const INFO = ['course.json', '课程.json']
const natural = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })

export const mediaOf = (file) => MEDIA_TYPES[path.extname(file).toLowerCase()] || null
const hidden = (name) => name.startsWith('.') || name.startsWith('@') || name === '#recycle'

/**
 * 扫媒体根目录：一级目录 = 课程，里面的媒体文件 = 章节（只看这一层，按文件名自然排序）。
 * 课程目录里可选 course.json：{ title, category, description }；可选 cover.jpg / cover.png
 * 返回 [{ dirKey, title, category, description, cover, lessons: [{ mediaKey, title, mediaType, sizeBytes, sort, abs }] }]
 */
export function scanTree(root) {
  if (!root || !fs.existsSync(root)) return []
  const courses = []
  const dirs = fs.readdirSync(root, { withFileTypes: true }).filter(d => d.isDirectory() && !hidden(d.name)).map(d => d.name).sort(natural.compare)
  for (const dir of dirs) {
    const abs = path.join(root, dir)
    const names = fs.readdirSync(abs).filter(n => !hidden(n))
    let info = {}
    const infoFile = INFO.find(n => names.includes(n))
    if (infoFile) { try { info = JSON.parse(fs.readFileSync(path.join(abs, infoFile), 'utf8')) || {} } catch { info = {} } }
    const lessons = names.filter(n => mediaOf(n)).sort(natural.compare).map((n, i) => {
      const file = path.join(abs, n)
      const st = fs.statSync(file)
      return { mediaKey: `${dir}/${n}`, title: path.basename(n, path.extname(n)), mediaType: mediaOf(n).mediaType, sizeBytes: st.size, sort: i + 1, abs: file }
    })
    if (!lessons.length) continue
    courses.push({
      dirKey: dir,
      title: String(info.title || dir).slice(0, 200),
      category: String(info.category || '未分类').slice(0, 50),
      description: String(info.description || '').slice(0, 2000),
      cover: COVERS.find(n => names.includes(n)) || null,
      lessons
    })
  }
  return courses
}

/** 媒体根目录下的相对路径 → 绝对路径；越出根目录（../、绝对路径）返回 null */
export function resolveInside(root, rel) {
  const abs = path.resolve(root, rel)
  const base = path.resolve(root) + path.sep
  return abs.startsWith(base) ? abs : null
}

/** 读时长（秒，取整；读不出 0）。mp4 / m4a / m4v / mov 读 moov/mvhd；mp3 读 Xing 帧数或按首帧码率估 */
export function probeDuration(file) {
  try {
    const ext = path.extname(file).toLowerCase()
    return ext === '.mp3' ? mp3Duration(file) : isoDuration(file)
  } catch {
    return 0
  }
}

function readAt(fd, pos, len) {
  const b = Buffer.alloc(len)
  const n = fs.readSync(fd, b, 0, len, pos)
  return b.subarray(0, n)
}

function isoDuration(file) {
  const fd = fs.openSync(file, 'r')
  try {
    const size = fs.fstatSync(fd).size
    const find = (start, end, type) => {
      let pos = start
      while (pos + 8 <= end) {
        const h = readAt(fd, pos, 16)
        if (h.length < 8) return null
        let len = h.readUInt32BE(0)
        const t = h.toString('latin1', 4, 8)
        let hdr = 8
        if (len === 1) { len = Number(h.readBigUInt64BE(8)); hdr = 16 } else if (len === 0) len = end - pos
        if (len < hdr) return null
        if (t === type) return { start: pos + hdr, end: pos + len }
        pos += len
      }
      return null
    }
    const moov = find(0, size, 'moov')
    if (!moov) return 0
    const mvhd = find(moov.start, moov.end, 'mvhd')
    if (!mvhd) return 0
    const b = readAt(fd, mvhd.start, 32)
    const v1 = b[0] === 1
    const scale = v1 ? b.readUInt32BE(20) : b.readUInt32BE(12)
    const dur = v1 ? Number(b.readBigUInt64BE(24)) : b.readUInt32BE(16)
    return scale ? Math.round(dur / scale) : 0
  } finally {
    fs.closeSync(fd)
  }
}

const MP3_RATES = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] }
const MP3_KBPS_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320]
const MP3_KBPS_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]

function mp3Duration(file) {
  const fd = fs.openSync(file, 'r')
  try {
    const size = fs.fstatSync(fd).size
    let head = readAt(fd, 0, 10), off = 0
    if (head.toString('latin1', 0, 3) === 'ID3') off = 10 + ((head[6] & 127) << 21 | (head[7] & 127) << 14 | (head[8] & 127) << 7 | (head[9] & 127))
    const b = readAt(fd, off, 8192)
    for (let i = 0; i + 4 < b.length; i++) {
      if (b[i] !== 0xff || (b[i + 1] & 0xe0) !== 0xe0) continue
      const ver = (b[i + 1] >> 3) & 3, layer = (b[i + 1] >> 1) & 3
      const br = (b[i + 2] >> 4) & 15, sr = (b[i + 2] >> 2) & 3
      if (ver === 1 || layer !== 1 || br === 0 || br === 15 || sr === 3) continue
      const rate = MP3_RATES[ver][sr]
      const kbps = (ver === 3 ? MP3_KBPS_V1 : MP3_KBPS_V2)[br]
      const spf = ver === 3 ? 1152 : 576
      const mono = ((b[i + 3] >> 6) & 3) === 3
      const sideInfo = ver === 3 ? (mono ? 17 : 32) : (mono ? 9 : 17)
      const x = i + 4 + sideInfo
      const tag = b.toString('latin1', x, x + 4)
      if ((tag === 'Xing' || tag === 'Info') && b.length >= x + 12 && (b.readUInt32BE(x + 4) & 1)) return Math.round(b.readUInt32BE(x + 8) * spf / rate)
      return Math.round(((size - off - i) * 8) / (kbps * 1000))
    }
    return 0
  } finally {
    fs.closeSync(fd)
  }
}
