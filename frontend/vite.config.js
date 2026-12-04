import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'
import { fileURLToPath, URL } from 'node:url'

const target = process.env.VITE_API_TARGET || 'http://localhost:3020'
// 开发 :5173（vite dev）/ 预览 :5200（vite preview），都把 /api、/health、登录（/sso、/logout）转给后端 :3020
const proxy = Object.fromEntries(['/api', '/health', '/sso', '/logout'].map(p => [p, { target, changeOrigin: true }]))

export default defineConfig({
  // 资源用相对路径：装在以虎 One 的 /apps/learn/ 下也能用
  base: './',
  define: { __BUILD_TIME__: JSON.stringify(new Date().toISOString()) },
  plugins: [
    vue(),
    AutoImport({ resolvers: [ElementPlusResolver()] }),
    Components({ resolvers: [ElementPlusResolver()] })
  ],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  build: {
    chunkSizeWarningLimit: 1000,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return
          if (/node_modules\/(element-plus|@element-plus)\//.test(id)) return 'vendor-element'
          if (/node_modules\/(vue|@vue|vue-router)\//.test(id)) return 'vendor-vue'
        }
      }
    }
  },
  server: { port: 5173, proxy },
  preview: { port: 5200, strictPort: true, proxy }
})
