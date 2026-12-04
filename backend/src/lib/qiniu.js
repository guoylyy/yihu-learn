// 七牛：只做「测试连通」（用 AK/SK 查这个桶绑定的域名），FEATURE_QINIU=true 才挂接口。私有空间签名播放在 v0.3
import crypto from 'node:crypto'

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_')

/** 管理接口的 QBox 凭证：签 "<path>?<query>\n" */
export function qboxAuth(accessKey, secretKey, pathAndQuery) {
  const sign = crypto.createHmac('sha1', secretKey).update(`${pathAndQuery}\n`).digest()
  return `QBox ${accessKey}:${b64url(sign)}`
}

/** 永远不抛：{ ok, message, domains? } */
export async function testConnect({ accessKey, secretKey, bucket }, { fetchImpl = fetch, timeoutMs = 8000 } = {}) {
  if (!accessKey || !secretKey || !bucket) return { ok: false, message: 'AK、SK、桶名都要填' }
  const pq = `/v6/domain/list?tbl=${encodeURIComponent(bucket)}`
  let r
  try {
    r = await fetchImpl(`https://api.qiniu.com${pq}`, { headers: { Authorization: qboxAuth(accessKey, secretKey, pq) }, signal: AbortSignal.timeout(timeoutMs) })
  } catch {
    return { ok: false, message: '连不上七牛（网络不通或超时），稍后再试' }
  }
  if (r.status === 401) return { ok: false, message: 'AK / SK 不对（七牛返回 401）' }
  if (r.status === 612 || r.status === 631) return { ok: false, message: `找不到桶「${bucket}」，检查桶名和所在账号` }
  if (!r.ok) return { ok: false, message: `七牛返回 HTTP ${r.status}` }
  const domains = await r.json().catch(() => [])
  return { ok: true, domains: Array.isArray(domains) ? domains : [], message: Array.isArray(domains) && domains.length ? `连通了，桶绑定的域名：${domains.join('、')}` : '连通了，但这个桶还没绑定域名' }
}
