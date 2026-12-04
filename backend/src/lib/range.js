// HTTP Range（只支持单段，iOS Safari 拖进度用的就是这种）。
// 返回 { start, end }（含 end）；没带 Range 返回 null；不合法 / 越界返回 'invalid'（回 416）
export function parseRange(header, size) {
  if (!header) return null
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim())
  if (!m || (m[1] === '' && m[2] === '') || size <= 0) return 'invalid'
  let start, end
  if (m[1] === '') { // bytes=-500：最后 500 字节
    const n = Number(m[2])
    if (n === 0) return 'invalid'
    start = Math.max(0, size - n); end = size - 1
  } else {
    start = Number(m[1])
    end = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1)
  }
  if (start >= size || start > end) return 'invalid'
  return { start, end }
}
