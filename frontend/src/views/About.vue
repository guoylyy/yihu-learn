<template>
  <PageHead title="关于" back="/me" />
  <div class="page">
    <div v-if="a" class="rows kv">
      <div v-for="[k, v] in items" :key="k" class="row"><span class="k">{{ k }}</span><span class="main v">{{ v }}</span></div>
    </div>
    <p class="muted small foot">以虎 One 官方应用 · code: learn · 更新说明见仓库 CHANGELOG.md</p>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import PageHead from '../components/PageHead.vue'
import { api } from '../api.js'

/* global __BUILD_TIME__ */
const a = ref(null)
const fmt = (iso) => (iso ? new Date(iso).toLocaleString('zh-CN', { hour12: false }) : '—')
const items = computed(() => a.value && [
  ['版本', `v${a.value.version}`],
  ['构建时间', fmt(a.value.buildTime || __BUILD_TIME__)],
  ['启动时间', fmt(a.value.startedAt)],
  ['数据目录', a.value.dataDir],
  ['媒体目录', a.value.mediaRoot],
  ['库版本', `${a.value.dbVersion || '未迁移'} · SQLite ${a.value.sqlite || '?'} · ${(a.value.dbSize / 1024).toFixed(0)} KB`],
  ['AI 模型', a.value.aiModel],
  ['Node', a.value.node]
])
onMounted(async () => { a.value = await api.get('about') })
</script>

<style scoped>
.kv .row { cursor: default; align-items: flex-start; min-height: 48px; }
.kv .row:hover { background: none; }
.k { flex: none; width: 72px; color: var(--yh-text-3); font-size: 14px; }
.v { font-size: 14px; word-break: break-all; }
.foot { margin-top: 12px; }
</style>
