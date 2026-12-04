import { createRouter, createWebHashHistory } from 'vue-router'
import { session, checkSession } from './session.js'

// tab：底部 / 侧栏哪一项亮
const routes = [
  { path: '/', redirect: '/today' },
  { path: '/login', component: () => import('./views/Login.vue'), meta: { title: '空间口令', bare: true } },
  { path: '/today', component: () => import('./views/Today.vue'), meta: { title: '今天', tab: 'today' } },
  { path: '/courses', component: () => import('./views/Courses.vue'), meta: { title: '课程', tab: 'courses' } },
  { path: '/courses/:id', component: () => import('./views/Course.vue'), meta: { title: '课程', tab: 'courses' } },
  { path: '/play/:id', component: () => import('./views/Player.vue'), meta: { title: '播放', tab: 'courses' } },
  { path: '/notes', component: () => import('./views/Notes.vue'), meta: { title: '笔记', tab: 'notes' } },
  { path: '/write/:lessonId', component: () => import('./views/Write.vue'), meta: { title: '写点什么', tab: 'notes' } },
  { path: '/outputs', component: () => import('./views/Outputs.vue'), meta: { title: '学习输出', tab: 'notes' } },
  { path: '/outputs/:id', component: () => import('./views/Output.vue'), meta: { title: '学习输出', tab: 'notes' } },
  { path: '/me', component: () => import('./views/Me.vue'), meta: { title: '我的', tab: 'me' } },
  { path: '/help', component: () => import('./views/Help.vue'), meta: { title: '帮助', tab: 'me' } },
  { path: '/about', component: () => import('./views/About.vue'), meta: { title: '关于', tab: 'me' } },
  { path: '/:p(.*)*', redirect: '/today' }
]

export const router = createRouter({ history: createWebHashHistory(), routes, scrollBehavior: () => ({ top: 0 }) })

router.beforeEach(async (to) => {
  if (!session.checked) await checkSession()
  if (to.path !== '/login' && !session.authed) return { path: '/login', query: { next: to.fullPath } }
  if (to.path === '/login' && session.authed) return '/today'
})
router.afterEach((to) => { document.title = `${to.meta.title ? to.meta.title + ' · ' : ''}课程学习空间` })
