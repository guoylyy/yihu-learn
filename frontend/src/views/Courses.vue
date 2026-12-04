<template>
  <PageHead title="课程" :desc="d ? `${d.total} 门` : ''">
    <button class="text-link" :disabled="scanning" @click="scan">{{ scanning ? '扫描中…' : '重新扫描' }}</button>
  </PageHead>
  <div class="page">
    <div v-if="!d" class="empty">加载中…</div>
    <div v-else-if="!d.total" class="empty">
      还没有课程。把课程放进媒体目录：<br />
      <code>{{ d.mediaRoot }}</code><br />
      一个文件夹一门课，里面放 m4a / mp3 / mp4 / m4v / mov，文件名排序就是章节顺序。放好后点右上角「重新扫描」。
    </div>
    <section v-for="g in d?.groups || []" :key="g.category" class="group">
      <div class="section-head"><h2>{{ g.category }}</h2></div>
      <div class="rows">
        <button v-for="c in g.courses" :key="c.id" class="row" @click="router.push(`/courses/${c.id}`)">
          <Cover :course="c" :size="44" />
          <span class="main">
            <span class="title ellipsis">{{ c.title }}</span>
            <span class="sub">{{ c.completedCount }}/{{ c.lessonCount }} 节 · {{ c.durationSec > 0 ? `共 ${minutesText(c.durationSec)}` : '时长未知' }}</span>
            <span class="bar"><i :style="{ width: `${pct(c.completedCount, c.lessonCount)}%` }" /></span>
          </span>
          <Icon name="chev" :size="18" class="chev" />
        </button>
      </div>
    </section>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import PageHead from '../components/PageHead.vue'
import Icon from '../components/Icon.vue'
import Cover from '../components/Cover.vue'
import { api } from '../api.js'
import { minutesText, pct } from '../format.js'

const router = useRouter()
const d = ref(null)
const scanning = ref(false)
const load = async () => { d.value = await api.get('courses') }
async function scan() {
  scanning.value = true
  try {
    const r = await api.post('library/scan')
    ElMessage.success(r.exists ? `扫完了：${r.courses} 门课 ${r.lessons} 节${r.added ? `，新增 ${r.added} 节` : ''}${r.missing ? `，${r.missing} 节文件不见了` : ''}` : `媒体目录不存在：${r.root}`)
    await load()
  } finally {
    scanning.value = false
  }
}
onMounted(load)
</script>

<style scoped>
.group:first-child .section-head { margin-top: -4px; }
.group + .group { margin-top: 12px; }
code { font-size: 13px; background: var(--yh-fill-2); padding: 2px 6px; border-radius: 4px; word-break: break-all; }
</style>
