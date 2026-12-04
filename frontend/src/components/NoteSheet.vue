<template>
  <!-- 记笔记：抽屉，不跳页。窄屏从底部弹出，宽屏在右侧 -->
  <el-drawer :model-value="modelValue" :direction="isMobile ? 'btt' : 'rtl'" :size="isMobile ? 'auto' : '420px'" :with-header="false" :class="{ 'sheet-bottom': isMobile }" append-to-body @update:model-value="$emit('update:modelValue', $event)" @opened="focus">
    <div class="sheet-head">
      <button class="icon-btn" aria-label="关闭" @click="$emit('update:modelValue', false)"><Icon name="close" :size="20" /></button>
      <h3>{{ editing ? '改笔记' : '记笔记' }}</h3>
      <button class="text-link" :disabled="!body.trim() || busy" @click="save">保存</button>
    </div>
    <div class="sheet-body">
      <div class="at">
        <span class="muted small">时间点</span>
        <el-input v-model="at" class="tap-input at-input num" inputmode="numeric" placeholder="mm:ss" />
        <button class="text-link" @click="at = clock(currentTime())">用当前 {{ clock(currentTime()) }}</button>
      </div>
      <el-input ref="input" v-model="body" class="tap-input" type="textarea" :autosize="{ minRows: 4, maxRows: 10 }" maxlength="5000" placeholder="这一刻想记下什么？" />
    </div>
  </el-drawer>
</template>

<script setup>
import { nextTick, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import Icon from './Icon.vue'
import { api } from '../api.js'
import { clock, parseClock } from '../format.js'
import { isMobile } from '../viewport.js'

const props = defineProps({ modelValue: Boolean, lessonId: { type: Number, required: true }, currentTime: { type: Function, required: true }, note: Object })
const emit = defineEmits(['update:modelValue', 'saved'])
const at = ref('00:00'), body = ref(''), busy = ref(false), editing = ref(null), input = ref(null)

// 打开时带上当前播放位置（可改）；传了 note 就是改那一条
watch(() => props.modelValue, (open) => {
  if (!open) return
  editing.value = props.note || null
  at.value = clock(props.note ? props.note.atSec : props.currentTime())
  body.value = props.note?.body || ''
})
const focus = () => nextTick(() => input.value?.focus())

async function save() {
  const sec = parseClock(at.value)
  if (sec === null) return ElMessage.error('时间点写成 mm:ss，如 03:20')
  busy.value = true
  try {
    const n = editing.value
      ? await api.patch(`notes/${editing.value.id}`, { atSec: sec, body: body.value })
      : await api.post('notes', { lessonId: props.lessonId, atSec: sec, body: body.value })
    ElMessage.success(editing.value ? '改好了' : `记下了 · ${clock(n.atSec)}`)
    emit('saved', n)
    emit('update:modelValue', false)
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.at { display: flex; align-items: center; gap: 8px; margin-bottom: 12px; }
.at-input { width: 96px; }
</style>
