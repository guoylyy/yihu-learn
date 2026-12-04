<template>
  <PageHead title="我的" />
  <div class="page">
    <!-- 指标：窄屏一行 3 个，其余收进「全部指标」 -->
    <section v-if="s" class="card">
      <div class="stats">
        <div class="stat"><b>{{ s.weekMinutes }}</b><span>本周分钟</span></div>
        <div class="stat"><b>{{ s.streak }}</b><span>连续天数</span></div>
        <div class="stat"><b>{{ s.completedLessons }}</b><span>完成课时</span></div>
        <div v-if="!isMobile || all" class="stat"><b>{{ s.outputs }}</b><span>输出篇数</span></div>
      </div>
      <div v-if="all" class="stats more">
        <div class="stat"><b>{{ s.todayMinutes }}</b><span>今日分钟</span></div>
        <div class="stat"><b>{{ s.totalMinutes }}</b><span>累计分钟</span></div>
        <div class="stat"><b>{{ s.notes }}</b><span>笔记条数</span></div>
        <div class="stat"><b>{{ s.weekCompleted }}</b><span>本周完成</span></div>
      </div>
      <button class="text-link all" @click="all = !all">{{ all ? '收起' : '全部指标' }}</button>
    </section>

    <!-- 本周计划 -->
    <section class="section">
      <div class="section-head">
        <h2>本周计划<span v-if="plan" class="muted small"> · 每周 {{ plan.targetMinutes }} 分钟{{ plan.by === 'rule' ? '，按每天平均排' : '' }}</span></h2>
        <button class="text-link" :disabled="planBusy" @click="makePlan">{{ plan ? '重新排' : '排一份' }}</button>
      </div>
      <!-- 只列有安排的天，一行一天：「4 日 周五 · 2 节」，没安排的不占行 -->
      <ul v-if="plan && planDays.length" class="plan-list card">
        <li v-for="d in planDays" :key="d.date" :class="{ today: d.date === plan.today }" :title="d.items.map(it => it.title).join('、')">
          <span class="num">{{ dayLabel(d.date) }}</span> · {{ d.items.length }} 节<span v-if="d.date === plan.today" class="tag">今天</span>
        </li>
      </ul>
      <p v-else-if="plan" class="muted small">这 7 天没排到课：章节都学完了，或者还没有课程。</p>
      <p v-else class="muted small">按「每周可投入」把没学完的章节排进接下来 7 天，每天 1–2 节。</p>
    </section>

    <section class="section">
      <div class="rows">
        <button class="row" @click="router.push('/outputs')"><span class="main title">学习输出</span><span class="end">{{ s?.outputs ?? '' }} 篇</span><Icon name="chev" :size="18" class="chev" /></button>
      </div>
    </section>

    <section class="section">
      <div class="section-head"><h2>设置</h2></div>
      <div class="rows">
        <button class="row" @click="open('media')"><span class="main"><span class="title">媒体目录</span><span class="sub ellipsis">{{ cfg?.mediaRootEffective }}</span></span><Icon name="chev" :size="18" class="chev" /></button>
        <button class="row" @click="open('weekly')"><span class="main title">每周可投入</span><span class="end">{{ cfg?.weeklyMinutes }} 分钟</span><Icon name="chev" :size="18" class="chev" /></button>
        <button v-if="session.features.qiniu" class="row" @click="open('qiniu')"><span class="main title">七牛云存储</span><span class="end">{{ cfg?.qiniu.accessKey && cfg?.qiniu.hasSecret ? cfg.qiniu.bucket || '已配置' : '未配置' }}</span><Icon name="chev" :size="18" class="chev" /></button>
      </div>
    </section>

    <section class="section">
      <div class="rows">
        <button class="row" @click="router.push('/help')"><span class="main title">帮助</span><Icon name="chev" :size="18" class="chev" /></button>
        <button class="row" @click="router.push('/about')"><span class="main title">关于</span><span class="end">v{{ version }}</span><Icon name="chev" :size="18" class="chev" /></button>
        <a v-if="!session.devMode" class="row" href="logout"><span class="main"><span class="title">退出登录</span><span class="sub ellipsis">当前：{{ session.user?.name }}（以虎 One 账号）</span></span></a>
      </div>
    </section>

    <!-- 设置表单：抽屉，标题右侧文字链保存 -->
    <el-drawer v-model="sheet" :direction="isMobile ? 'btt' : 'rtl'" :size="isMobile ? 'auto' : '440px'" :with-header="false" :class="{ 'sheet-bottom': isMobile }" append-to-body>
      <div class="sheet-head">
        <button class="icon-btn" aria-label="关闭" @click="sheet = false"><Icon name="close" :size="20" /></button>
        <h3>{{ TITLES[kind] }}</h3>
        <button v-if="kind === 'qiniu'" class="text-link" :disabled="busy" @click="testQiniu">测试连通</button>
        <button class="text-link" :disabled="busy" @click="save">保存</button>
      </div>
      <div class="sheet-body">
        <template v-if="kind === 'media'">
          <div class="field">
            <label>媒体目录（绝对路径，留空用默认）</label>
            <el-input v-model="f.mediaRoot" class="tap-input" :placeholder="cfg.mediaRootDefault" />
            <div class="help">一个文件夹一门课，里面放 m4a / mp3 / mp4 / m4v / mov；文件名排序就是章节顺序。可选 course.json（title / category / description）和 cover.jpg。默认目录：{{ cfg.mediaRootDefault }}{{ cfg.mediaRootExists ? '' : '（现在还不存在）' }}</div>
          </div>
        </template>
        <template v-else-if="kind === 'weekly'">
          <div class="field">
            <label>每周可投入（分钟）</label>
            <el-input v-model.number="f.weeklyMinutes" class="tap-input" type="number" inputmode="numeric" />
            <div class="help">排「本周计划」时按每天平均分：{{ Math.round((Number(f.weeklyMinutes) || 0) / 7) }} 分钟 / 天。</div>
          </div>
        </template>
        <template v-else-if="kind === 'qiniu'">
          <div class="field"><label>AccessKey</label><el-input v-model="f.accessKey" class="tap-input" autocomplete="off" /></div>
          <div class="field"><label>SecretKey</label><el-input v-model="f.secretKey" class="tap-input" type="password" show-password autocomplete="off" data-1p-ignore :placeholder="cfg.qiniu.hasSecret ? '已保存，留空不改' : ''" /></div>
          <div class="field"><label>空间（桶）名</label><el-input v-model="f.bucket" class="tap-input" /></div>
          <div class="field"><label>访问域名</label><el-input v-model="f.domain" class="tap-input" placeholder="https://cdn.example.com" /></div>
          <div class="field switch"><label>私有空间（播放地址要签名）</label><el-switch v-model="f.private" class="tap" /></div>
          <p v-if="testMsg" class="notice">{{ testMsg }}</p>
          <div class="help">存在本应用的数据库里，不写 .env。现在只保存和测试连通；按七牛 key 前缀导入课程、私有空间签名播放在 v0.3。</div>
        </template>
      </div>
    </el-drawer>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import PageHead from '../components/PageHead.vue'
import Icon from '../components/Icon.vue'
import { api } from '../api.js'
import { dayText } from '../format.js'
import { isMobile } from '../viewport.js'
import { session } from '../session.js'

const router = useRouter()
const TITLES = { media: '媒体目录', weekly: '每周可投入', qiniu: '七牛云存储' }
const s = ref(null), cfg = ref(null), plan = ref(null), version = ref('')
const all = ref(false), sheet = ref(false), kind = ref(''), busy = ref(false), planBusy = ref(false), testMsg = ref('')
const f = reactive({})
const planDays = computed(() => (plan.value?.days || []).filter(d => d.items.length))
const dayLabel = (date) => dayText(date).replace(/^\d+月(\d+)日/, '$1 日')

onMounted(async () => {
  ;[s.value, cfg.value, plan.value] = await Promise.all([api.get('stats'), api.get('settings'), api.get('plan')])
  // 版本号从 api/me 取（反代到根路径时 health 会落到静态服务）；取不到再回退 health
  version.value = (await api.get('me', undefined, { quiet: true }).catch(() => ({}))).version
    || (await fetch('health').then(r => r.json()).catch(() => ({}))).version || ''
})

function open(k) {
  kind.value = k
  testMsg.value = ''
  for (const key of Object.keys(f)) delete f[key]
  if (k === 'media') f.mediaRoot = cfg.value.mediaRoot
  if (k === 'weekly') f.weeklyMinutes = cfg.value.weeklyMinutes
  if (k === 'qiniu') Object.assign(f, { ...cfg.value.qiniu, secretKey: '' })
  sheet.value = true
}

async function save() {
  busy.value = true
  try {
    const body = kind.value === 'qiniu' ? { qiniu: { accessKey: f.accessKey, secretKey: f.secretKey, bucket: f.bucket, domain: f.domain, private: f.private } } : { ...f }
    cfg.value = await api.put('settings', body)
    ElMessage.success('保存好了')
    if (kind.value === 'media') {
      const r = await api.post('library/scan')
      ElMessage.success(`重新扫描：${r.courses} 门课 ${r.lessons} 节`)
    }
    sheet.value = false
  } finally {
    busy.value = false
  }
}

async function testQiniu() {
  busy.value = true
  testMsg.value = '正在连七牛…'
  try {
    const r = await api.post('settings/qiniu/test', { accessKey: f.accessKey, secretKey: f.secretKey, bucket: f.bucket })
    testMsg.value = r.message
  } catch {
    testMsg.value = '测试没做成，稍后再试'
  } finally {
    busy.value = false
  }
}

async function makePlan() {
  planBusy.value = true
  try {
    plan.value = await api.post('plan')
    if (plan.value.notice) ElMessage.info(plan.value.notice.replace('固定模板', '每天平均排'))
  } finally {
    planBusy.value = false
  }
}

</script>

<style scoped>
.card { position: relative; padding-bottom: 4px; }
.more { margin-top: 12px; padding-top: 12px; border-top: 1px solid var(--yh-border-soft); }
.all { margin-left: -4px; }
.section-head h2 span { font-weight: 400; }
.plan-list { list-style: none; margin: 0; padding: 6px 16px; }
.plan-list li { padding: 6px 0; font-size: 14px; line-height: 1.6; }
.plan-list li + li { border-top: 1px solid var(--yh-border-soft); }
.plan-list li.today { font-weight: 600; }
.tag { margin-left: 8px; font-size: 12px; font-weight: 400; color: var(--yh-highlight); }
.switch { display: flex; align-items: center; justify-content: space-between; }
.switch label { margin: 0; }
</style>
