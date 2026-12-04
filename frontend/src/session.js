// 空间口令会话：路由守卫读它；接口 401 时由 api.js 置为过期
import { reactive } from 'vue'

export const session = reactive({
  checked: false, authed: false, hasPassword: true,
  expire(needSetup) {
    session.authed = false
    if (needSetup !== undefined) session.hasPassword = !needSetup
    if (!location.hash.startsWith('#/login')) location.hash = `#/login?next=${encodeURIComponent(location.hash.slice(1) || '/today')}`
  }
})

export async function checkSession() {
  try {
    const r = await fetch('api/auth/state', { credentials: 'same-origin' }).then(r => r.json())
    Object.assign(session, { checked: true, authed: !!r.data?.authed, hasPassword: !!r.data?.hasPassword })
  } catch {
    Object.assign(session, { checked: true, authed: false })
  }
  return session
}
