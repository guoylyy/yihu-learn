// 和以虎 One 打交道的地方：统一登录（SDK）、MCP 的 access_token、本地开发身份。
// 平台账号 → 本应用 userId 只在这里换（localUserId）；v0.4 多用户时改这一处
import { Workspace } from './yh-one.mjs'
import { OWNER } from './prisma.js'

export const ws = new Workspace()

/** 平台配过（装在以虎 One 上，或登记成外部应用）：有 YH_CLIENT_ID 或 YH_APP_ID 就算 */
export const platformConfigured = () => !!(process.env.YH_CLIENT_ID || process.env.YH_APP_ID)

/**
 * 本地开发模式：没接平台、不是生产环境、且显式设了 DEV_USER=1 —— 以「本地开发用户」（userId=1）进入。
 * 平台一配上（YH_CLIENT_ID / YH_APP_ID）或 NODE_ENV=production 就自动关掉，页面上的提示条也跟着消失
 */
export function devMode() {
  return process.env.DEV_USER === '1' && !platformConfigured() && !ws.enabled && process.env.NODE_ENV !== 'production'
}

export function devUser() {
  return devMode() ? { id: OWNER, platformId: null, name: '本地开发用户', dev: true } : null
}

/**
 * 平台用户 → 本应用的 userId。单人模式（v0.2–v0.3）：谁登录都记在 OWNER=1 名下，
 * 和 v0.1 的空间口令一样是「一份进度」；第一个登录的平台用户记成空间主人（owner.platformUserId），v0.4 拆分数据时用
 */
export const localUserId = (platformUser) => (platformUser ? OWNER : null)

/** MCP 调用者：接了平台就用平台签发的 access_token 换用户；本地开发 / 测试（没接平台、非生产）只要带了 Bearer 就当空间主人 */
export async function mcpUser(authorization) {
  if (!String(authorization || '').startsWith('Bearer ') || !authorization.slice(7).trim()) return null
  if (ws.enabled) return ws.userFromToken(authorization)
  if (process.env.NODE_ENV === 'production') return null
  return { id: OWNER, name: '本地开发' }
}

export const appUrl = (path = '/') => (ws.appUrl ? `${ws.appUrl}/#${path}` : undefined)
