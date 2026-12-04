<template>
  <PageHead title="今天" :desc="d?.today ? dayText(d.today) : ''" />
  <div class="page">
    <div v-if="!d" class="empty">加载中…</div>
    <template v-else>
      <!-- 继续学习 -->
      <section class="card cont">
        <template v-if="d.continue">
          <div class="label small muted">{{ d.continue.kind === 'next' ? '上次那节听完了，接下来' : '继续学习' }} · {{ d.continue.courseTitle }}</div>
          <div class="lesson ellipsis">{{ d.continue.title }}</div>
          <div class="bar"><i :style="{ width: `${pct(d.continue.positionSec, d.continue.durationSec)}%` }" /></div>
          <div class="foot">
            <span class="num muted">{{ clock(d.continue.positionSec) }} / {{ clock(d.continue.durationSec) }}</span>
            <el-button class="tap" type="primary" @click="go(d.continue)">{{ d.continue.positionSec > 0 ? '接着听' : '开始听' }}</el-button>
          </div>
        </template>
        <template v-else-if="d.empty">
          <div class="lesson">还没有课程</div>
          <p class="muted small">把课程放进媒体目录（一个文件夹一门课），到「课程」页点「重新扫描」。</p>
        </template>
        <template v-else-if="d.allDone">
          <div class="lesson">全部学完了</div>
          <p class="muted small">去「笔记」里回顾一下，或者写一篇学习输出。</p>
        </template>
        <template v-else>
          <div class="label small muted">还没开始</div>
          <div class="lesson">从下面的推荐开始第一节</div>
        </template>
      </section>

      <!-- 三个数一行 -->
      <section class="stats section">
        <div class="stat"><b>{{ d.stats.todayMinutes }}</b><span>今日分钟</span></div>
        <div class="stat"><b>{{ d.stats.streak }}</b><span>连续天数</span></div>
        <div class="stat"><b>{{ d.stats.weekCompleted }}</b><span>本周完成节数</span></div>
      </section>

      <!-- 今日推荐 1 条 -->
      <section v-if="d.recommend" class="section">
        <div class="section-head"><h2>今日推荐</h2></div>
        <div class="rows">
          <button class="row" @click="go(d.recommend)">
            <span class="kind"><Icon :name="d.recommend.mediaType === 'video' ? 'play' : 'audio'" :size="20" /></span>
            <span class="main">
              <span class="title ellipsis">{{ d.recommend.title }}</span>
              <span class="sub">{{ d.recommend.reason }}</span>
            </span>
            <span class="end num">{{ minutesText(d.recommend.durationSec) }}</span>
          </button>
        </div>
      </section>

      <!-- 本周进度：周一到周日 7 段，满 30 分钟主色、没满边框色，今天加一圈描边 -->
      <section class="section week" data-block="week">
        <div class="section-head">
          <h2>本周进度</h2>
          <span class="small muted num">本周 {{ d.week.minutes }} 分钟 / 目标 {{ d.week.targetMinutes }} 分钟</span>
        </div>
        <div class="card days">
          <div v-for="(x, i) in d.week.days" :key="x.date" class="day" :class="{ ok: x.reached, today: x.today, future: x.future }" :aria-label="`${WEEK[i]} ${x.minutes} 分钟${x.reached ? '，达标' : ''}${x.today ? '（今天）' : ''}`">
            <i class="seg" />
            <span class="dlabel">{{ WEEK[i] }}</span>
            <span class="dmin num">{{ x.future ? '' : x.minutes }}</span>
          </div>
        </div>
      </section>

      <!-- 最近笔记 3 条：一行一条，点了回那节的那个时间 -->
      <section class="section" data-block="notes">
        <div class="section-head">
          <h2>最近笔记</h2>
          <button class="text-link" @click="router.push('/notes')">全部笔记 →</button>
        </div>
        <div v-if="d.recentNotes.length" class="rows">
          <button v-for="n in d.recentNotes" :key="n.id" class="row note" @click="router.push({ path: `/play/${n.lessonId}`, query: { t: n.atSec } })">
            <span class="main ellipsis"><b class="num stamp">{{ clock(n.atSec) }}</b> · {{ n.courseTitle }} · {{ n.head }}</span>
          </button>
        </div>
        <p v-else class="muted small none">还没有笔记。在播放页点「记笔记」，会自动带上当前的时间点。</p>
      </section>
    </template>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import PageHead from '../components/PageHead.vue'
import Icon from '../components/Icon.vue'
import { api } from '../api.js'
import { clock, dayText, minutesText, pct } from '../format.js'

const WEEK = ['一', '二', '三', '四', '五', '六', '日']
const router = useRouter()
const d = ref(null)
const go = (x) => router.push(`/play/${x.lessonId}`)
onMounted(async () => { d.value = await api.get('today') })
</script>

<style scoped>
.cont { display: flex; flex-direction: column; gap: 8px; }
.lesson { font-size: 17px; font-weight: 600; }
.cont p { margin: 0; line-height: 1.6; }
.foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.kind { flex: none; display: flex; align-items: center; justify-content: center; width: 36px; height: 36px; border-radius: var(--yh-radius-sm); background: var(--yh-fill-2); color: var(--yh-text-2); }
.section-head .num { white-space: nowrap; }
/* 本周进度：7 段横排，条高 8px */
.days { display: flex; gap: 8px; padding: 14px 14px 10px; }
.day { flex: 1; min-width: 0; display: flex; flex-direction: column; align-items: center; gap: 6px; }
.seg { display: block; width: 100%; height: 8px; border-radius: 4px; background: var(--yh-border); }
.day.ok .seg { background: var(--yh-primary); }
.day.today .seg { outline: 2px solid var(--yh-highlight); outline-offset: 2px; }
.dlabel { font-size: 12px; color: var(--yh-text-2); line-height: 1; margin-top: 2px; }
.day.today .dlabel { color: var(--yh-text); font-weight: 600; }
.dmin { font-size: 11px; color: var(--yh-text-3); line-height: 1; min-height: 11px; }
/* 最近笔记：一行一条 */
.note { min-height: 44px; padding-top: 8px; padding-bottom: 8px; }
.note .main { display: block; font-size: 14px; color: var(--yh-text-2); }
.stamp { color: var(--yh-highlight); font-weight: 600; }
.none { margin: 0; line-height: 1.6; }
</style>
