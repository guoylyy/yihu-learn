// 输出文章的极简 Markdown 渲染（标题、引用、列表、段落、行内代码、粗体）。先整体转义，不放任何原始 HTML
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const inline = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')

export function renderMd(md) {
  const out = []
  let list = false, para = []
  const flush = () => { if (para.length) { out.push(`<p>${para.map(inline).join('<br>')}</p>`); para = [] } }
  const endList = () => { if (list) { out.push('</ul>'); list = false } }
  for (const raw of String(md || '').split('\n')) {
    const line = raw.trimEnd()
    let m
    if (!line.trim()) { flush(); endList(); continue }
    if ((m = /^(#{1,3})\s+(.*)$/.exec(line))) { flush(); endList(); out.push(`<h${m[1].length + 1}>${inline(m[2])}</h${m[1].length + 1}>`); continue }
    if ((m = /^>\s?(.*)$/.exec(line))) { flush(); endList(); out.push(`<blockquote>${inline(m[1])}</blockquote>`); continue }
    if ((m = /^[-*]\s+(.*)$/.exec(line))) { flush(); if (!list) { out.push('<ul>'); list = true } out.push(`<li>${inline(m[1])}</li>`); continue }
    endList(); para.push(line)
  }
  flush(); endList()
  return out.join('\n')
}
