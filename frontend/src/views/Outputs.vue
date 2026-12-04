<template>
  <PageHead title="学习输出" :desc="list ? `${list.length} 篇` : ''" back="/notes" />
  <div class="page">
    <div v-if="list && !list.length" class="empty">还没有输出。听完一节后点「写点什么」：回答 3 个追问，生成一篇文章草稿。</div>
    <div v-else-if="list" class="rows">
      <button v-for="o in list" :key="o.id" class="row" @click="router.push(`/outputs/${o.id}`)">
        <span class="main">
          <span class="title ellipsis">{{ o.title }}</span>
          <span class="sub ellipsis">《{{ o.courseTitle }}》{{ o.lessonTitle }}</span>
          <span v-if="o.excerpt" class="sub ellipsis">{{ o.excerpt }}</span>
        </span>
        <span class="end small">{{ dateTime(o.createdAt) }}</span>
      </button>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import PageHead from '../components/PageHead.vue'
import { api } from '../api.js'
import { dateTime } from '../format.js'

const router = useRouter()
const list = ref(null)
onMounted(async () => { list.value = await api.get('outputs') })
</script>
