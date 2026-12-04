<template>
  <!-- 本地开发模式（后端 DEV_USER=1、没接平台）：顶部一条 32px 提示，接了平台自动没有 -->
  <div v-if="session.devMode" class="dev-bar" role="status">本地开发模式 · 未接平台登录</div>
  <div v-if="session.checked && !session.user" class="page offline">连不上服务器，稍后刷新再试。</div>
  <div v-else class="shell">
    <!-- 宽屏：左侧列表式导航 -->
    <aside class="side">
      <div class="brand">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 4H18a2 2 0 0 1 2 2V14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" /><path d="M8 20.125h8M12 16v4" /><path class="accent" d="M10.25 7v6l5-3Z" stroke="none" /></svg>
        课程学习空间
      </div>
      <nav>
        <router-link v-for="t in TABS" :key="t.key" :to="t.to" class="side-item" :class="{ on: route.meta.tab === t.key }">
          <Icon :name="t.key" :size="20" />{{ t.label }}
        </router-link>
      </nav>
    </aside>
    <main class="content">
      <router-view :key="route.path" />
    </main>
    <!-- 窄屏：底部 4 个 tab，列表式（不做带边框的按钮） -->
    <nav class="tabbar" aria-label="主导航">
      <router-link v-for="t in TABS" :key="t.key" :to="t.to" class="tab-item" :class="{ on: route.meta.tab === t.key }">
        <Icon :name="t.key" :size="22" /><span>{{ t.label }}</span>
      </router-link>
    </nav>
  </div>
</template>

<script setup>
import { useRoute } from 'vue-router'
import Icon from './components/Icon.vue'
import { session } from './session.js'

const route = useRoute()
const TABS = [
  { key: 'today', to: '/today', label: '今天' },
  { key: 'courses', to: '/courses', label: '课程' },
  { key: 'notes', to: '/notes', label: '笔记' },
  { key: 'me', to: '/me', label: '我的' }
]
</script>

<style scoped>
.dev-bar { display: flex; align-items: center; justify-content: center; height: 32px; padding: 0 12px; background: var(--yh-highlight-soft); color: var(--yh-warning); border-bottom: 1px solid var(--yh-border); font-size: 13px; font-weight: 600; white-space: nowrap; }
.offline { padding-top: 48px; color: var(--yh-text-3); }
.shell { min-height: 100vh; }
.content { padding-bottom: calc(var(--yh-tabbar-h) + env(safe-area-inset-bottom)); }
.side { display: none; }
.tabbar { position: fixed; left: 0; right: 0; bottom: 0; z-index: 20; display: flex; padding-bottom: env(safe-area-inset-bottom); background: var(--yh-card); border-top: 1px solid var(--yh-border); }
.tab-item { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; min-height: var(--yh-tabbar-h); color: var(--yh-text-3); font-size: 12px; }
.tab-item.on { color: var(--yh-text); font-weight: 600; }
.tab-item.on svg { color: var(--yh-highlight); }

@media (min-width: 761px) {
  .shell { display: flex; }
  .tabbar { display: none; }
  .content { flex: 1; min-width: 0; padding-bottom: 32px; }
  .side { display: block; flex: none; width: var(--yh-sidebar-w); position: sticky; top: 0; height: 100vh; background: var(--yh-sidebar); border-right: 1px solid var(--yh-border); padding: 12px 10px; }
  .brand { display: flex; align-items: center; gap: 8px; min-height: 48px; padding: 0 12px 8px; font-weight: 600; font-size: 15px; }
  .brand .accent { fill: var(--yh-highlight); }
  nav { display: flex; flex-direction: column; gap: 2px; }
  .side-item { display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 0 12px; border-radius: var(--yh-radius-sm); color: var(--yh-text); font-size: 15px; }
  .side-item:hover { background: var(--yh-hover); }
  .side-item.on { background: var(--yh-nav-active-bg); color: var(--yh-nav-active-color); font-weight: 600; }
}
</style>
