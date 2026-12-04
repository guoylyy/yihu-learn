// 显示用的小工具
export function clock(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0))
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60
  const mm = String(m).padStart(2, '0'), ss = String(r).padStart(2, '0')
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}
export function parseClock(v) {
  const s = String(v ?? '').trim()
  if (/^\d+$/.test(s)) return Number(s)
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})$/.exec(s)
  if (!m || Number(m[3]) > 59) return null
  return Number(m[1] || 0) * 3600 + Number(m[2]) * 60 + Number(m[3])
}
export const minutesText = (sec) => (sec > 0 ? `${Math.max(1, Math.round(sec / 60))} 分钟` : '时长未知')
const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
export function dayText(d = new Date()) {
  const x = typeof d === 'string' ? new Date(`${d}T00:00:00`) : d
  return `${x.getMonth() + 1}月${x.getDate()}日 ${WEEK[x.getDay()]}`
}
export function dateTime(iso) {
  const d = new Date(iso)
  const now = new Date()
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  if (d.toDateString() === now.toDateString()) return `今天 ${hm}`
  return `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`
}
export const firstLine = (s, n = 60) => {
  const t = String(s || '').split('\n').map(x => x.trim()).find(Boolean) || ''
  return t.length > n ? `${t.slice(0, n)}…` : t
}
export const pct = (pos, dur) => (dur > 0 ? Math.min(100, Math.round((pos / dur) * 100)) : 0)
