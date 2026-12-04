// 学习日一律用 YYYY-MM-DD 字符串（按设置的时区），时刻用 Date。换算只在这里
export const DEFAULT_TZ = 'Asia/Shanghai'

/** 某时刻在时区里是哪一天 */
export function dayInTz(at = new Date(), tz = DEFAULT_TZ) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
}

export function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** 这一周的周一 */
export function weekStart(day) {
  const dow = new Date(`${day}T00:00:00Z`).getUTCDay() // 0 = 周日
  return addDays(day, dow === 0 ? -6 : 1 - dow)
}

/** 秒 → mm:ss（满一小时 h:mm:ss） */
export function clock(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0))
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60
  const mm = String(m).padStart(2, '0'), ss = String(r).padStart(2, '0')
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

/** mm:ss / h:mm:ss / 纯秒数 → 秒；不认识返回 null */
export function parseClock(v) {
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? Math.floor(v) : null
  const s = String(v ?? '').trim()
  if (/^\d+$/.test(s)) return Number(s)
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})$/.exec(s)
  if (!m || Number(m[3]) > 59 || (m[1] && Number(m[2]) > 59)) return null
  return Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3])
}
