<template>
  <!-- 课程封面：有 cover.jpg 用图，没有就「首字 + 主色块」 -->
  <div class="cover" :style="{ width: `${size}px`, height: `${size}px`, fontSize: `${Math.round(size * 0.42)}px` }">
    <img v-if="course.hasCover && !broken" :src="api.url(`courses/${course.id}/cover`)" alt="" @error="broken = true" />
    <span v-else>{{ initial }}</span>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { api } from '../api.js'

const props = defineProps({ course: { type: Object, required: true }, size: { type: Number, default: 48 } })
const broken = ref(false)
const initial = computed(() => [...String(props.course.title || '课').replace(/^[\d\s.、_-]+/, '')][0] || '课')
</script>

<style scoped>
.cover { flex: none; display: flex; align-items: center; justify-content: center; border-radius: var(--yh-radius-sm); background: var(--yh-primary); color: var(--yh-on-primary); font-weight: 600; overflow: hidden; }
.cover img { width: 100%; height: 100%; object-fit: cover; }
</style>
