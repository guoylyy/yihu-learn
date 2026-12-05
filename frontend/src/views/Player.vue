<template>
  <PageHead :title="l?.course.title || '播放'" :back="l ? `/courses/${l.course.id}` : '/courses'" />
  <div v-if="l" class="page player">
    <!-- 播放器：竖屏全宽；横屏（手机）铺满屏幕 -->
    <div v-if="l.mediaType === 'video'" class="stage video">
      <video ref="media" :src="src" controls playsinline preload="metadata" v-bind="handlers" />
    </div>
    <div v-else class="stage audio">
      <div class="disc"><Icon name="audio" :size="40" /></div>
      <audio ref="media" :src="src" controls playsinline preload="metadata" v-bind="handlers" />
    </div>

    <h2 class="lesson">{{ l.title }}</h2>
    <div class="muted small num" data-test="lesson-meta">第 {{ index + 1 }}/{{ l.lessons.length }} 节 · {{ completed ? '已听完' : `已听 ${heard}%` }}</div>

    <!-- 主次分明：记笔记是主按钮（主色底），听完了 / 写点什么是次按钮（描边） -->
    <div class="actions">
      <el-button class="tap" type="primary" @click="openNote()">记笔记</el-button>
      <el-button v-if="!completed" class="tap btn-secondary" @click="markDone">听完了</el-button>
      <el-button v-else class="tap btn-secondary" @click="router.push(`/write/${l.id}`)">写点什么</el-button>
      <button v-if="l.nextId" class="text-link next" @click="router.push(`/play/${l.nextId}`)">下一节</button>
    </div>

    <section v-if="notes.length" class="section">
      <div class="section-head"><h2>本节笔记</h2></div>
      <div class="rows">
        <div v-for="n in notes" :key="n.id" class="row note">
          <button class="stamp num" @click="seek(n.atSec)">{{ clock(n.atSec) }}</button>
          <span class="main body">{{ n.body }}</span>
          <button class="text-link" @click="openNote(n)">改</button>
          <button class="text-link danger" @click="remove(n)">{{ confirmId === n.id ? '确认删' : '删' }}</button>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="section-head"><h2>章节</h2></div>
      <div class="rows">
        <button v-for="(x, i) in l.lessons" :key="x.id" class="row" :class="{ cur: x.id === l.id }" @click="x.id !== l.id && router.push(`/play/${x.id}`)">
          <span class="num muted idx">{{ i + 1 }}</span>
          <span class="main"><span class="title ellipsis">{{ x.title }}</span></span>
          <span class="end num">{{ x.id === l.id ? '正在播' : x.completedAt ? '已听完' : clock(x.durationSec) }}</span>
        </button>
      </div>
    </section>

    <NoteSheet v-model="sheet" :lesson-id="l.id" :current-time="now" :note="editingNote" @saved="loadNotes" />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import PageHead from '../components/PageHead.vue'
import Icon from '../components/Icon.vue'
import NoteSheet from '../components/NoteSheet.vue'
import { api } from '../api.js'
import { clock, pct } from '../format.js'

const route = useRoute()
const router = useRouter()
const id = Number(route.params.id)
const l = ref(null), notes = ref([]), media = ref(null)
const completed = ref(false), sheet = ref(false), editingNote = ref(null), confirmId = ref(null)
const src = computed(() => api.url(`media/${id}`))
const index = computed(() => l.value.lessons.findIndex(x => x.id === l.value.id))
// 已听百分比：播放中跟着当前位置走，没播之前用上次的位置
const pos = ref(0), dur = ref(0)
const heard = computed(() => pct(pos.value, dur.value))
const now = () => media.value?.currentTime || 0

// ---- 进度上报：每 10 秒 + 暂停 + 离开页（切后台 / 关页面用 sendBeacon）----
// deltaSec 是两次上报之间真正播放的秒数（timeupdate 的小步累加；拖进度的大跳不算）
// 位置不可信时不报：媒体还没拿到元数据（readyState 0，比如切后台被系统回收后重新加载中），这时 currentTime 是 0，报上去会把进度冲掉
let unsent = 0, lastT = null, timer = null, resumed = false
const known = () => media.value && resumed && media.value.readyState >= 1
function payload() {
  const el = media.value
  const p = { lessonId: id, positionSec: Math.floor(el?.currentTime || 0), durationSec: Math.floor(Number.isFinite(el?.duration) ? el.duration : 0), deltaSec: Math.round(unsent) }
  unsent = 0
  return p
}
async function report() {
  if (!known()) return
  const r = await api.post('progress', payload(), { quiet: true }).catch(() => null)
  if (r?.justCompleted) { completed.value = true; ElMessage.success('这节听完了，可以「写点什么」') }
}
function beacon() {
  if (known()) api.beacon('progress', payload())
}
const handlers = {
  onLoadedmetadata() { resumed ? restore() : resume() },
  onTimeupdate() {
    const el = media.value
    if (!el || el.readyState < 1) return // 重新加载时那次「归零」的 timeupdate 不算，pos 留着给 restore 用
    if (lastT !== null && !el.paused && !el.seeking) {
      const d = el.currentTime - lastT
      if (d > 0 && d < 3) unsent += d
    }
    lastT = el.currentTime
    pos.value = el.currentTime
    if (Number.isFinite(el.duration) && el.duration > 0) dur.value = el.duration
  },
  onSeeked() { lastT = media.value?.currentTime ?? null },
  onPause: report,
  onEnded: report,
  onPlay() { lastT = media.value?.currentTime ?? null }
}

// 进来从上次位置起播（?t= 优先：从笔记跳回来）；听完过的从头
function resume() {
  const el = media.value
  if (!el || resumed) return
  const t = route.query.t !== undefined ? Number(route.query.t) : null
  const dur = Number.isFinite(el.duration) ? el.duration : l.value.durationSec
  let start = t ?? (l.value.completedAt || l.value.positionSec >= dur - 5 ? 0 : l.value.positionSec)
  if (!Number.isFinite(start) || start < 0) start = 0
  if (start > 0) el.currentTime = Math.min(start, Math.max(0, dur - 1))
  lastT = el.currentTime
  resumed = true
  if (t !== null) el.play().catch(() => {}) // 从笔记点过来：直接接着播（浏览器不让就等用户点）
}
// 切后台回来媒体被重新加载（iOS 省内存会这样）：元数据再来一次、位置回到 0，就跳回刚才听到的地方
function restore() {
  const el = media.value
  if (el && el.currentTime < 1 && pos.value >= 1) {
    el.currentTime = Math.min(pos.value, Math.max(0, (Number.isFinite(el.duration) ? el.duration : dur.value) - 1))
    lastT = el.currentTime
  }
}
function seek(sec) {
  const el = media.value
  if (!el) return
  el.currentTime = sec
  el.play().catch(() => {})
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

// 横屏（手机看视频）自动全屏：能调全屏接口就调，调不了 CSS 也会把播放器铺满
const landscape = window.matchMedia('(orientation: landscape) and (max-height: 500px)')
function onOrientation(e) {
  const el = media.value
  if (!e.matches || !el || l.value?.mediaType !== 'video' || document.fullscreenElement) return
  const req = el.requestFullscreen?.bind(el) || el.webkitEnterFullscreen?.bind(el)
  try { req && Promise.resolve(req()).catch(() => {}) } catch { /* 不让全屏就用 CSS 铺满 */ }
}
// 切后台：立刻 beacon 一次；回前台：后台时计时器被冻住，正在播就补报一次，把这段时间的位置对齐
const onHide = () => {
  if (document.visibilityState === 'hidden') beacon()
  else if (media.value && !media.value.paused) report()
}

async function loadNotes() { notes.value = await api.get('notes', { lessonId: id }) }
function openNote(n = null) { editingNote.value = n; sheet.value = true }
async function remove(n) {
  if (confirmId.value !== n.id) { confirmId.value = n.id; setTimeout(() => { if (confirmId.value === n.id) confirmId.value = null }, 3000); return }
  await api.del(`notes/${n.id}`)
  confirmId.value = null
  await loadNotes()
}
async function markDone() {
  await report()
  await api.post(`lessons/${id}/done`)
  completed.value = true
  router.push(`/write/${id}`)
}

onMounted(async () => {
  l.value = await api.get(`lessons/${id}`)
  completed.value = !!l.value.completedAt
  pos.value = l.value.positionSec || 0
  dur.value = l.value.durationSec || 0
  loadNotes()
  timer = setInterval(() => { if (media.value && !media.value.paused) report() }, 10_000)
  document.addEventListener('visibilitychange', onHide)
  window.addEventListener('pagehide', beacon)
  landscape.addEventListener('change', onOrientation)
})
onBeforeRouteLeave(() => { beacon() })
onBeforeUnmount(() => {
  clearInterval(timer)
  document.removeEventListener('visibilitychange', onHide)
  window.removeEventListener('pagehide', beacon)
  landscape.removeEventListener('change', onOrientation)
})
</script>

<style scoped>
.stage { margin: 0 calc(-1 * var(--learn-pad)); background: var(--yh-text); }
.stage video { display: block; width: 100%; max-height: 70vh; aspect-ratio: 16 / 9; background: var(--yh-text); }
.stage.audio { background: var(--yh-fill-2); padding: 20px var(--learn-pad) 16px; display: flex; flex-direction: column; align-items: center; gap: 16px; }
.disc { display: flex; align-items: center; justify-content: center; width: 96px; height: 96px; border-radius: 50%; background: var(--yh-primary); color: var(--yh-on-primary); }
.stage audio { width: 100%; }
.lesson { margin: 14px 0 2px; font-size: 18px; font-weight: 600; }
.actions { display: flex; align-items: center; gap: 8px; margin-top: 14px; flex-wrap: wrap; }
.actions .el-button + .el-button { margin-left: 0; }
/* 次按钮：白底描边、正文色（平台色板：主按钮主色底，次按钮描边） */
.btn-secondary.el-button {
  --el-button-bg-color: var(--yh-card);
  --el-button-text-color: var(--yh-text);
  --el-button-border-color: var(--yh-border-strong);
  --el-button-hover-bg-color: var(--yh-hover);
  --el-button-hover-text-color: var(--yh-text);
  --el-button-hover-border-color: var(--yh-border-strong);
  --el-button-active-bg-color: var(--yh-fill-3);
  --el-button-active-text-color: var(--yh-text);
  --el-button-active-border-color: var(--yh-border-strong);
}
.next { margin-left: auto; }
.note { cursor: default; align-items: flex-start; gap: 8px; padding-right: 8px; }
.note .body { white-space: pre-wrap; word-break: break-word; padding-top: 11px; font-size: 14px; }
.stamp { flex: none; min-height: 44px; min-width: 56px; border: 0; background: none; color: var(--yh-highlight); font-size: 14px; cursor: pointer; text-align: left; padding: 0; }
.row.cur { background: var(--yh-fill); }
.row.cur .title { font-weight: 600; }
.idx { width: 20px; flex: none; font-size: 13px; }
@media (min-width: 761px) {
  .stage { margin: 0; border-radius: var(--yh-radius); overflow: hidden; }
}
/* 手机横屏：视频铺满（拿不到全屏接口时的兜底） */
@media (orientation: landscape) and (max-height: 500px) {
  .stage.video { position: fixed; inset: 0; z-index: 50; margin: 0; display: flex; align-items: center; justify-content: center; }
  .stage.video video { width: 100%; height: 100%; max-height: none; aspect-ratio: auto; object-fit: contain; }
}
</style>
