import { createApp } from 'vue'
import 'element-plus/dist/index.css'
import './yh-vi.css'
import './styles.css'
import App from './App.vue'
import { router } from './router.js'

createApp(App).use(router).mount('#app')
