// 响应统一 { code: 0, data }；业务里抛 badRequest / notFound
export class HttpError extends Error {
  constructor(status, message, extra) { super(message); this.status = status; this.extra = extra }
}
export const badRequest = (m) => new HttpError(400, m)
export const unauthorized = (m = '请先输入空间口令', extra) => new HttpError(401, m, extra)
export const notFound = (m = '不存在') => new HttpError(404, m)

/** 路由保持薄：wrap(req => svc.fn(...)) */
export const wrap = (fn) => async (req, res) => {
  try {
    const data = await fn(req, res)
    if (!res.headersSent) res.json({ code: 0, data: data ?? null })
  } catch (e) {
    const status = e.status || 500
    if (status >= 500) console.error('[learn]', req.method, req.originalUrl, e)
    if (!res.headersSent) res.status(status).json({ code: status, message: status >= 500 ? '服务器出错了，请稍后再试' : e.message, ...(e.extra || {}) })
  }
}

/** 正整数 id，不是就 400 */
export function intId(v, what = 'id') {
  const n = Number(v)
  if (!Number.isInteger(n) || n <= 0) throw badRequest(`${what} 不对`)
  return n
}
