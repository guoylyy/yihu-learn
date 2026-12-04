// 和以虎 One 打交道的地方。v0.1 只用来校验 MCP 的 access_token；统一登录（/sso/callback）v0.2 再接
import { Workspace } from './yh-one.mjs'

export const ws = new Workspace()

/** MCP 调用者：接了平台就用平台签发的 access_token 换用户；本地开发 / 测试（没接平台、非生产）只要带了 Bearer 就当空间主人 */
export async function mcpUser(authorization) {
  if (!String(authorization || '').startsWith('Bearer ') || !authorization.slice(7).trim()) return null
  if (ws.enabled) return ws.userFromToken(authorization)
  if (process.env.NODE_ENV === 'production') return null
  return { id: 1, name: '本地开发' }
}

export const appUrl = (path = '/') => (ws.appUrl ? `${ws.appUrl}/#${path}` : undefined)
