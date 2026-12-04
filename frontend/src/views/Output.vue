<template>
  <PageHead title="学习输出" back="/outputs">
    <template v-if="o && !editing">
      <a class="text-link" :href="api.url(`outputs/${o.id}/export`)" download>导出 .md</a>
      <button class="text-link" @click="startEdit">编辑</button>
    </template>
    <template v-else-if="editing">
      <button class="text-link" @click="editing = false">取消</button>
      <button class="text-link" :disabled="busy" @click="save">保存</button>
    </template>
  </PageHead>
  <div v-if="o" class="page">
    <p class="muted small src">《{{ o.courseTitle }}》· {{ o.lessonTitle }} · {{ dateTime(o.createdAt) }}</p>
    <template v-if="editing">
      <el-input v-model="form.title" class="tap-input field" maxlength="100" />
      <el-input v-model="form.bodyMd" class="tap-input" type="textarea" :autosize="{ minRows: 14, maxRows: 40 }" />
    </template>
    <article v-else class="md" v-html="renderMd(o.bodyMd)" />
    <div class="foot">
      <button class="text-link" @click="router.push(`/play/${o.lessonId}`)">回到这节课</button>
      <button class="text-link danger" @click="remove">{{ confirming ? '确认删除' : '删除' }}</button>
    </div>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import PageHead from '../components/PageHead.vue'
import { api } from '../api.js'
import { dateTime } from '../format.js'
import { renderMd } from '../markdown.js'

const route = useRoute()
const router = useRouter()
const o = ref(null), editing = ref(false), busy = ref(false), confirming = ref(false)
const form = reactive({ title: '', bodyMd: '' })
onMounted(async () => { o.value = await api.get(`outputs/${route.params.id}`) })
function startEdit() { Object.assign(form, { title: o.value.title, bodyMd: o.value.bodyMd }); editing.value = true }
async function save() {
  busy.value = true
  try { o.value = await api.put(`outputs/${o.value.id}`, form); editing.value = false; ElMessage.success('存好了') } finally { busy.value = false }
}
async function remove() {
  if (!confirming.value) { confirming.value = true; setTimeout(() => { confirming.value = false }, 3000); return }
  await api.del(`outputs/${o.value.id}`)
  router.replace('/outputs')
}
</script>

<style scoped>
.src { margin: 0 0 8px; }
.field { margin-bottom: 12px; }
.md { font-size: 15px; line-height: 1.8; word-break: break-word; }
.md :deep(h2) { font-size: 20px; margin: 8px 0 12px; }
.md :deep(h3) { font-size: 16px; margin: 20px 0 8px; }
.md :deep(blockquote) { margin: 0 0 12px; padding: 4px 12px; border-left: 3px solid var(--yh-border-strong); color: var(--yh-text-2); }
.md :deep(code) { font-size: 13px; background: var(--yh-fill-2); padding: 1px 6px; border-radius: 4px; }
.md :deep(ul) { padding-left: 20px; }
.foot { display: flex; justify-content: space-between; margin-top: 24px; border-top: 1px solid var(--yh-border-soft); padding-top: 4px; }
</style>
