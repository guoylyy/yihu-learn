// AI 三处（课后追问、推荐理由、周计划）共用的通道。v0.1 只做接口位和降级：
//   没配模型 → 直接走规则 / 固定模板；配了但失败（超时、报错、输出不合格）→ 同样走兜底，带一句人话提示。
// 不管哪种，调用方都拿到 200 + 可用结果，绝不 500。v0.3 接平台模型时只改 chat()
import * as settings from './settings.js'

export const NOTICE_OFF = '还没配 AI 模型，用的是固定模板'
export const NOTICE_FAIL = 'AI 这次没回应，先用固定模板，不影响使用'

/** 配齐了才返回 { baseUrl, apiKey, model } */
export async function config() {
  const s = await settings.getAll()
  const c = { baseUrl: s['ai.baseUrl'].replace(/\/+$/, ''), apiKey: s['ai.apiKey'], model: s['ai.model'] }
  return c.baseUrl && c.apiKey && c.model ? c : null
}

/** OpenAI 兼容的 chat/completions；失败一律抛错，由 withFallback 接住 */
export async function chat(c, messages, { timeoutMs = 15000, fetchImpl = fetch } = {}) {
  const r = await fetchImpl(`${c.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c.apiKey}` },
    body: JSON.stringify({ model: c.model, messages, temperature: 0.4 }),
    signal: AbortSignal.timeout(timeoutMs)
  })
  if (!r.ok) throw new Error(`模型返回 HTTP ${r.status}`)
  const j = await r.json()
  const text = j?.choices?.[0]?.message?.content
  if (!text) throw new Error('模型没有返回内容')
  return text
}

/**
 * 先试 AI，不行就兜底。永远不抛。
 * @param {(c) => Promise<any>} tryAi 拿到配置后调模型、并把输出校验成最终结果（不合格就 throw）
 * @param {() => any} fallback 规则 / 模板
 * @returns {{ value, by: 'ai' | 'template', model?: string, notice?: string }}
 */
export async function withFallback(tryAi, fallback) {
  let c = null
  try { c = await config() } catch { c = null }
  if (!c) return { value: await fallback(), by: 'template', notice: NOTICE_OFF }
  try {
    return { value: await tryAi(c), by: 'ai', model: c.model }
  } catch (e) {
    console.warn(`[learn] AI 调用失败，已降级：${e.message}`)
    return { value: await fallback(), by: 'template', notice: NOTICE_FAIL }
  }
}

export async function modelLabel() {
  const c = await config().catch(() => null)
  return c ? c.model : null
}
