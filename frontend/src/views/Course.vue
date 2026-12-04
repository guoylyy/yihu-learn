<template>
  <PageHead :title="c?.title || '课程'" back="/courses" />
  <div v-if="c" class="page">
    <section class="intro">
      <Cover :course="c" :size="56" />
      <div class="main">
        <div class="muted small">{{ c.category }} · {{ c.lessonCount }} 节 · {{ c.durationSec > 0 ? `共 ${minutesText(c.durationSec)}` : '时长未知' }}</div>
        <div class="bar gap8"><i :style="{ width: `${pct(c.completedCount, c.lessonCount)}%` }" /></div>
        <div class="muted small gap4">已听完 {{ c.completedCount }} 节</div>
      </div>
    </section>
    <p v-if="c.description" class="desc">{{ c.description }}</p>
    <div class="section-head"><h2>章节</h2></div>
    <div class="rows">
      <button v-for="(l, i) in c.lessons" :key="l.id" class="row" @click="router.push(`/play/${l.id}`)">
        <span class="idx num" :class="{ done: l.completedAt }">
          <Icon v-if="l.completedAt" name="check" :size="16" /><template v-else>{{ i + 1 }}</template>
        </span>
        <span class="main"><span class="title ellipsis">{{ l.title }}</span></span>
        <span class="end num">{{ status(l) }}</span>
      </button>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PageHead from '../components/PageHead.vue'
import Icon from '../components/Icon.vue'
import Cover from '../components/Cover.vue'
import { api } from '../api.js'
import { clock, minutesText, pct } from '../format.js'

const route = useRoute()
const router = useRouter()
const c = ref(null)
const status = (l) => (l.completedAt ? '已听完' : l.positionSec > 0 ? `听到 ${clock(l.positionSec)}` : clock(l.durationSec))
onMounted(async () => { c.value = await api.get(`courses/${route.params.id}`) })
</script>

<style scoped>
.intro { display: flex; gap: 14px; align-items: center; }
.intro .main { flex: 1; min-width: 0; }
.desc { margin: 12px 0 0; font-size: 14px; line-height: 1.7; color: var(--yh-text-2); }
.section-head { margin-top: 12px; }
.idx { flex: none; display: flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 50%; background: var(--yh-fill-2); color: var(--yh-text-2); font-size: 13px; }
.idx.done { background: var(--yh-primary); color: var(--yh-on-primary); }
</style>
