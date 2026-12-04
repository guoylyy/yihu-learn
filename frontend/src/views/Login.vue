<template>
  <div class="login">
    <form class="box" @submit.prevent="submit">
      <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 4H18a2 2 0 0 1 2 2V14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z" /><path d="M8 20.125h8M12 16v4" /><path class="accent" d="M10.25 7v6l5-3Z" stroke="none" /></svg>
      <h1>课程学习空间</h1>
      <p class="muted small">{{ setup ? '第一次使用：设一个空间口令。家人共用时把口令告诉他们，不要和别人共享。' : '输入空间口令进入。' }}</p>
      <el-input v-model="pw" class="tap-input" type="password" show-password size="large" :placeholder="setup ? '新口令（至少 4 位）' : '空间口令'" autocomplete="current-password" autofocus />
      <el-input v-if="setup" v-model="pw2" class="tap-input" type="password" show-password size="large" placeholder="再输一遍" autocomplete="new-password" />
      <el-button class="tap" type="primary" native-type="submit" :loading="busy" :disabled="!pw">{{ setup ? '设好了，进入' : '进入' }}</el-button>
      <p class="muted small foot">会话保存 7 天。忘了口令：管理员在服务器上删 Setting 表里的 auth.passwordHash 后重设。</p>
    </form>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { session, checkSession } from '../session.js'

const route = useRoute()
const router = useRouter()
const pw = ref(''), pw2 = ref(''), busy = ref(false)
const setup = computed(() => !session.hasPassword)

async function submit() {
  if (setup.value && pw.value !== pw2.value) return ElMessage.error('两次输入的不一样')
  busy.value = true
  try {
    const r = await fetch(`api/auth/${setup.value ? 'setup' : 'login'}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw.value }) }).then(r => r.json())
    if (r.code !== 0) { ElMessage.error(r.message || '出错了'); if (r.needSetup) session.hasPassword = false; return }
    await checkSession()
    router.replace(String(route.query.next || '/today'))
  } catch {
    ElMessage.error('网络不通，请稍后再试')
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.login { min-height: 100vh; display: flex; align-items: flex-start; justify-content: center; padding: calc(12vh + env(safe-area-inset-top)) 16px 24px; }
.box { width: 100%; max-width: 360px; display: flex; flex-direction: column; gap: 12px; }
.box .accent { fill: var(--yh-highlight); }
h1 { margin: 4px 0 0; font-size: 22px; }
p { margin: 0 0 4px; line-height: 1.6; }
.foot { margin-top: 8px; }
</style>
