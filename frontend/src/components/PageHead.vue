<template>
  <!-- 页头一行：标题 + 一句说明（不再重复 H1），右侧放文字链 -->
  <header class="head">
    <button v-if="back" class="icon-btn" aria-label="返回" @click="goBack"><Icon name="back" /></button>
    <h1 class="ellipsis">{{ title }}<span v-if="desc" class="desc">{{ desc }}</span></h1>
    <div class="right"><slot /></div>
  </header>
</template>

<script setup>
import { useRouter } from 'vue-router'
import Icon from './Icon.vue'

const props = defineProps({ title: String, desc: String, back: [String, Boolean] })
const router = useRouter()
// 有历史就退一步，直接打开的页面退到给定的上级
const goBack = () => (window.history.state?.back ? router.back() : router.push(typeof props.back === 'string' ? props.back : '/today'))
</script>

<style scoped>
.head { display: flex; align-items: center; gap: 4px; min-height: 52px; padding: env(safe-area-inset-top) 8px 0 var(--learn-pad); position: sticky; top: 0; z-index: 5; background: var(--yh-bg); }
.head:has(.icon-btn) { padding-left: 4px; }
h1 { flex: 1; min-width: 0; margin: 0; font-size: 18px; font-weight: 600; }
.desc { margin-left: 8px; font-size: 13px; font-weight: 400; color: var(--yh-text-3); }
.right { display: flex; align-items: center; gap: 8px; flex: none; } /* 相邻文字链留 8px */
@media (min-width: 761px) { .head { min-height: 60px; padding-right: var(--learn-pad); } }
</style>
