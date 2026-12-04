<template>
  <PageHead title="写点什么" :back="`/play/${lessonId}`" />
  <div class="page">
    <div v-if="!q" class="empty">加载中…</div>
    <template v-else>
      <p class="muted small ref">《{{ q.courseTitle }}》· {{ q.lessonTitle }}</p>
      <p v-if="q.notice" class="notice">{{ q.notice }}</p>

      <!-- 第一步：回答三个追问 -->
      <template v-if="!draft">
        <div v-for="(item, i) in qa" :key="i" class="field">
          <label>{{ i + 1 }}. {{ item.q }}</label>
          <el-input v-model="item.a" class="tap-input" type="textarea" :autosize="{ minRows: 3, maxRows: 10 }" maxlength="5000" placeholder="写几句就行" />
        </div>
        <div class="field">
          <label>标题（可不填）</label>
          <el-input v-model="title" class="tap-input" maxlength="100" :placeholder="`${q.lessonTitle} · 学习笔记`" />
        </div>
        <el-button class="tap" type="primary" :loading="busy" :disabled="!qa.some(x => x.a.trim())" @click="makeDraft">生成文章草稿</el-button>
      </template>

      <!-- 第二步：改草稿、保存 -->
      <template v-else>
        <p v-if="draft.notice" class="notice">{{ draft.notice }}</p>
        <div class="field">
          <label>标题</label>
          <el-input v-model="draft.title" class="tap-input" maxlength="100" />
        </div>
        <div class="field">
          <label>正文（Markdown，可以直接改）</label>
          <el-input v-model="draft.bodyMd" class="tap-input" type="textarea" :autosize="{ minRows: 12, maxRows: 30 }" />
        </div>
        <div class="actions">
          <el-button class="tap" type="primary" :loading="busy" @click="save">保存为学习输出</el-button>
          <button class="text-link" @click="draft = null">回去改回答</button>
        </div>
      </template>
    </template>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import PageHead from '../components/PageHead.vue'
import { api } from '../api.js'

const route = useRoute()
const router = useRouter()
const lessonId = Number(route.params.lessonId)
const q = ref(null), qa = ref([]), title = ref(''), draft = ref(null), busy = ref(false)

onMounted(async () => {
  q.value = await api.get(`lessons/${lessonId}/questions`)
  qa.value = q.value.questions.map(x => ({ q: x, a: '' }))
})
async function makeDraft() {
  busy.value = true
  try { draft.value = await api.post('outputs/draft', { lessonId, title: title.value, qa: qa.value }) } finally { busy.value = false }
}
async function save() {
  busy.value = true
  try {
    const o = await api.post('outputs', { lessonId, title: draft.value.title, bodyMd: draft.value.bodyMd, kind: 'article', aiModel: draft.value.model })
    ElMessage.success('存好了')
    router.replace(`/outputs/${o.id}`)
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.ref { margin: 0 0 12px; }
.notice { margin: 0 0 16px; }
.field > label { font-size: 15px; color: var(--yh-text); line-height: 1.6; }
.actions { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
</style>
