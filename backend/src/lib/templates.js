// AI 不可用时的固定模板：课后三问、文章草稿。也是 AI 输出的兜底，改了补 test/ai.test.js
import { clock } from './dates.js'

const firstLine = (s, n = 30) => {
  const t = String(s || '').split('\n').map(x => x.trim()).find(Boolean) || ''
  return t.length > n ? `${t.slice(0, n)}…` : t
}

/** 三个具体的问题（不问「你有什么感受」这种空问题）；有笔记就从第一条笔记追问 */
export function templateQuestions({ lessonTitle, notes = [] }) {
  const note = notes.find(n => n.body?.trim())
  return [
    note
      ? `你在 ${clock(note.atSec)} 记了「${firstLine(note.body)}」——为什么记下这一句？它要解决的是什么问题？`
      : `「${lessonTitle}」里最关键的一个观点是什么？用一句话复述，不看原文。`,
    '这节课里哪个说法和你原来的理解不一样？举一个你自己遇到过的具体例子。',
    '接下来 7 天，你会在什么场景下用上它？写出第一步要做的事。'
  ]
}

/** 把三问的回答拼成 Markdown 文章草稿 */
export function templateArticle({ title, courseTitle, lessonTitle, qa = [], notes = [] }) {
  const parts = [`# ${title || lessonTitle}`, '', `> 来源：《${courseTitle}》· ${lessonTitle}`, '']
  for (const { q, a } of qa) {
    if (!String(a || '').trim()) continue
    parts.push(`## ${q}`, '', String(a).trim(), '')
  }
  const kept = notes.filter(n => n.body?.trim())
  if (kept.length) {
    parts.push('## 课堂笔记', '')
    for (const n of kept) parts.push(`- \`${clock(n.atSec)}\` ${String(n.body).trim().replace(/\n+/g, ' ')}`)
    parts.push('')
  }
  return parts.join('\n').trim() + '\n'
}

/** 模型回的三问：要恰好 3 个非空字符串，否则当作失败 */
export function parseQuestions(text) {
  let arr = null
  const m = /\[[\s\S]*\]/.exec(String(text || ''))
  if (m) { try { arr = JSON.parse(m[0]) } catch { arr = null } }
  if (!Array.isArray(arr)) arr = String(text || '').split('\n').map(s => s.replace(/^\s*(\d+[.、)]|[-*])\s*/, '').trim()).filter(Boolean)
  const qs = arr.map(x => String(x || '').trim()).filter(Boolean)
  if (qs.length < 3) throw new Error('模型没给出 3 个问题')
  return qs.slice(0, 3)
}
