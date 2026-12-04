// 登录状态：以虎 One 统一登录（没有应用内口令）。启动时取一次 api/me；没登录就整页跳 sso/login，
// 后端 302 去平台授权、回调后再 302 回到原来那页（#/xxx 一路带着）。本地开发模式（DEV_USER=1）后端直接当本地开发用户
import { reactive } from 'vue'

export const session = reactive({ checked: false, user: null, devMode: false, features: { qiniu: false } })

/** 整页跳统一登录。相对路径：应用挂在 /apps/learn/ 下 */
export function goLogin(hash = location.hash) {
  const next = `/${hash && hash.startsWith('#/') ? hash : ''}`
  location.href = `sso/login?next=${encodeURIComponent(next)}`
}

/** 取当前用户；401 → 跳登录，返回 null */
export async function loadMe() {
  let r
  try {
    r = await fetch('api/me', { credentials: 'same-origin' })
  } catch {
    session.checked = true
    return null
  }
  if (r.status === 401) { goLogin(); return null }
  const j = await r.json().catch(() => ({}))
  Object.assign(session, { checked: true, user: j.data?.user || null, devMode: !!j.data?.devMode, features: { qiniu: false, ...j.data?.features } })
  return session.user
}
