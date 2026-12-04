<template>
  <PageHead title="帮助" back="/me" />
  <div class="page doc">
    <h2>怎么放课程</h2>
    <p>媒体目录下，一个文件夹就是一门课，文件夹里的音视频（m4a、mp3、mp4、m4v、mov）就是章节，按文件名排序（「01 …」「02 …」「10 …」会按数字排）。放好后到「课程」页点「重新扫描」。重复扫描不会重复建课，文件挪走了课程会先藏起来，进度和笔记都保留。</p>
    <p>想给课程写分类和简介：在课程文件夹里放一个 <code>course.json</code>，内容如 <code>{"category": "管理", "description": "…"}</code>；放一张 <code>cover.jpg</code> 就有封面，没有就用课程名的第一个字。</p>
    <h2>续播和学习时长</h2>
    <p>播放时每 10 秒、暂停、离开页面都会记下位置，下次进来从那里接着播。听到 90% 或点「听完了」算完成。「今日分钟」只算真正播放的时间，拖进度条不算。</p>
    <h2>笔记</h2>
    <p>播放页点「记笔记」，时间点自动带上当前位置，可以改。笔记页点一条，回到那节课的那个时间点继续播。</p>
    <h2>学习输出</h2>
    <p>听完一节点「写点什么」：回答 3 个追问 → 生成文章草稿（Markdown）→ 改一改保存，能导出 .md。还没接 AI 模型时，追问用固定模板，推荐和计划用规则，功能都能用。</p>
    <h2>登录</h2>
    <p>用以虎 One 的账号登录（统一登录），应用里没有单独的密码。没登录时打开会先跳到以虎 One 登录页，登录后回到原来那一页；一次登录 7 天内不用再登。用 1Password 等密码管理器的，保存以虎 One 的账号就行。换账号：「我的 → 退出登录」。</p>
  </div>
</template>

<script setup>
import PageHead from '../components/PageHead.vue'
</script>

<style scoped>
.doc { font-size: 15px; line-height: 1.8; color: var(--yh-text-2); }
.doc h2 { font-size: 16px; color: var(--yh-text); margin: 20px 0 6px; }
.doc h2:first-child { margin-top: 4px; }
.doc p { margin: 0 0 8px; }
code { font-size: 13px; background: var(--yh-fill-2); padding: 1px 6px; border-radius: 4px; word-break: break-all; }
</style>
