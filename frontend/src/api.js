// 接口地址一律用相对路径（'api/x'）：应用挂在 /apps/learn/ 下
import { ElMessage } from 'element-plus'
import { session } from './session.js'

async function request(method, path, body, { quiet = false } = {}) {
  let r
  try {
    r = await fetch('api/' + path.replace(/^\//, ''), {
      method,
      credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined
    })
  } catch (e) {
    if (!quiet) ElMessage.error('网络不通，请稍后再试')
    throw e
  }
  const j = await r.json().catch(() => ({ code: r.status, message: `服务器返回 HTTP ${r.status}` }))
  // 会话过期 / 口令被改：回口令页
  if (r.status === 401 && !path.startsWith('auth/')) {
    session.expire(j.needSetup)
    throw new Error(j.message)
  }
  if (j.code !== 0) {
    if (!quiet) ElMessage.error(j.message || '出错了')
    throw Object.assign(new Error(j.message), { status: r.status })
  }
  return j.data
}

const qs = (q) => {
  const s = new URLSearchParams(Object.entries(q || {}).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString()
  return s ? `?${s}` : ''
}

export const api = {
  get: (path, q, opt) => request('GET', path + qs(q), undefined, opt),
  post: (path, body, opt) => request('POST', path, body || {}, opt),
  put: (path, body) => request('PUT', path, body || {}),
  patch: (path, body) => request('PATCH', path, body || {}),
  del: (path) => request('DELETE', path),
  url: (path) => 'api/' + path.replace(/^\//, ''),
  /** 离开页面时上报：sendBeacon 不会被页面卸载打断（发的是 text/plain，后端按 JSON 解析） */
  beacon: (path, body) => navigator.sendBeacon?.('api/' + path, new Blob([JSON.stringify(body)], { type: 'text/plain' }))
}
