<template>
  <PageHead title="笔记" :desc="list ? `${list.length} 条` : ''">
    <button class="text-link" @click="router.push('/outputs')">学习输出</button>
  </PageHead>
  <div class="page">
    <el-select v-model="courseId" class="tap-input filter" placeholder="全部课程" clearable @change="load">
      <el-option v-for="c in courses" :key="c.id" :label="c.title" :value="c.id" />
    </el-select>
    <div v-if="list && !list.length" class="empty">还没有笔记。在播放页点「记笔记」，会自动带上当前的时间点。</div>
    <div v-else-if="list" class="rows list">
      <button v-for="n in list" :key="n.id" class="row" @click="router.push({ path: `/play/${n.lessonId}`, query: { t: n.atSec } })">
        <span class="main">
          <span class="meta small muted ellipsis"><b class="num stamp">{{ clock(n.atSec) }}</b>{{ n.courseTitle }} · {{ n.lessonTitle }}</span>
          <span class="title">{{ firstLine(n.body) }}</span>
        </span>
        <span class="end small">{{ dateTime(n.createdAt) }}</span>
      </button>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import PageHead from '../components/PageHead.vue'
import { api } from '../api.js'
import { clock, dateTime, firstLine } from '../format.js'

const router = useRouter()
const list = ref(null), courses = ref([]), courseId = ref('')
const load = async () => { list.value = await api.get('notes', { courseId: courseId.value }) }
onMounted(async () => {
  load()
  courses.value = (await api.get('courses')).groups.flatMap(g => g.courses)
})
</script>

<style scoped>
.filter { width: 100%; max-width: 320px; margin-bottom: 12px; }
.meta { display: block; }
.stamp { color: var(--yh-highlight); font-weight: 600; margin-right: 8px; }
.list .title { margin-top: 2px; }
.list .row { align-items: flex-start; }
</style>
