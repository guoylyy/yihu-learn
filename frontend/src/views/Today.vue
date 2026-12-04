<template>
  <PageHead title="今天" :desc="dayText()" />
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
</style>
