# 课程学习空间（以虎 One 应用 · `learn`）

把散在七牛 / 本地硬盘的成套音视频课程，做成「**今天学什么 → 接着听 → 记一笔 → 写完一篇**」的闭环。手机 375 优先，装在以虎 One 个人空间。

当前 **v0.2 测试版**：以虎 One 统一登录、本地媒体目录、续播、时间戳笔记、今日指标与推荐（含本周进度、最近笔记）、课后输出（AI 可选、可降级）、设置与关于。怎么用见 [docs/使用说明.md](docs/使用说明.md)。

| 版本 | 内容 |
| --- | --- |
| v0.1 | 本地媒体扫描与播放（Range）、续播、笔记、今日指标、输出草稿、设置 / 关于、VI 令牌、375 布局、`yh check` 通过 |
| v0.2 | 平台统一登录（`/sso/login` → `/sso/callback`，删掉空间口令）、本地开发模式（`DEV_USER=1`）、今天页本周进度 + 最近笔记 |
| v0.3 | **七牛**私有空间签名播放 + 按 key 前缀批量导入（v0.2 暂缓：设置页隐藏，`FEATURE_QINIU=true` 才出现）；AI 计划与推荐接上模型、输出导出到知识库 |
| v0.4 | 家族多用户（邀请码加入、共享课程库、各自进度） |

## 结构

```
backend/   Node 24 + Express 4 + Prisma 6 + SQLite（库在 DATA_DIR/learn.db）
  src/lib/        纯逻辑：dates / media（扫描、读时长）/ range / stats / recommend / templates / qiniu
  src/services/   业务：library / progress / notes / outputs / today（推荐、计划）/ stats / settings / auth（统一登录）/ ai / about
  src/routes/     /api（薄路由）
  src/mcp.js      /mcp（无状态 JSON-RPC）
  test/           node:test，每个文件一个临时库
frontend/  Vue 3 + Element Plus + Vite（hash 路由，资源相对路径，挂在 /apps/learn/ 下也能用）
  src/yh-vi.css   平台设计令牌（npm run sync-vi 同步，勿手改）——全仓库唯一写颜色值的文件
```

## 本地开发

```bash
cd backend && npm install && npm run migrate && DEV_USER=1 npm run dev   # :3020（库和媒体在仓库根目录 data/）
cd frontend && npm install && npm run build && npm run preview  # :5200，/api、/sso、/logout 转给 :3020
cd backend && npm test                                          # 单元 + 接口测试
cd frontend && npm run build && npm test                        # 前端（Playwright：守卫、今天页、首屏像素）
cd ~/yihu-one-local && ./yh check ~/Develop/yihu/yihu-learn --strict
```

本地没有以虎 One 时设 `DEV_USER=1`（或写进 `backend/.env`）：以「本地开发用户」（userId=1）进入，页面顶部有一条「本地开发模式 · 未接平台登录」。一旦配了 `YH_CLIENT_ID` / `YH_APP_ID` 或 `NODE_ENV=production`，这个模式自动关掉。也可以 `STATIC_DIR=../frontend/dist` 让后端直接托管前端，只开 :3020 一个端口。

造测试媒体（不进仓库）：

```bash
F=ffmpeg; M=data/media
mkdir -p "$M/管理入门" "$M/写作基本功"
$F -f lavfi -i "sine=frequency=440:duration=24" -c:a aac "$M/管理入门/01 目标与关键结果.m4a"
$F -f lavfi -i "testsrc2=size=640x360:rate=24:duration=18" -f lavfi -i "sine=frequency=330:duration=18" \
   -c:v libx264 -pix_fmt yuv420p -c:a aac -shortest -movflags +faststart "$M/写作基本功/01 先想清楚再写.mp4"
```

## 接入以虎 One

- 清单 `yh-app.json`：`code=learn`、端口 3020、`/health`、`/mcp`、`ui.responsive=true`、`deploy.mode=manual`
- `database: true` 是清单要求的，但本应用用 **SQLite**（`/data/learn.db`），平台注入的 MySQL `DATABASE_URL` 不用
- 容器以 root 启动（平台的 `/data` 绑定挂载属主是 root），启动时 `prisma migrate deploy`
- 登录只走统一登录（v0.2 起，没有应用内口令）：`GET /sso/login` 302 到平台授权，`GET /sso/callback` 用 `lib/yh-one.mjs` 换人后写本应用会话 cookie `learn_sid`（HttpOnly、SameSite=Lax、7 天、路径限定 `/apps/learn`，签名密钥由 `YH_CLIENT_SECRET` 派生，服务端不存会话）；`/api/*` 未登录 `401 { code: 401, needLogin: true }`；`GET /logout` 清会话并让平台退出
- 环境变量：`YH_CLIENT_ID` / `YH_CLIENT_SECRET` / `YH_APP_URL` / `YH_API_URL` / `YH_WEB_URL` / `YH_BASE_PATH` 平台注入，不用手写；服务器上**不要**设 `DEV_USER`；`FEATURE_QINIU` 默认关
- 单人模式：谁登录都用 userId=1 那份数据（和 v0.1 共用口令一样），第一个登录的平台用户记成空间主人（`Setting.owner.platformUserId`），v0.4 多用户时据此拆分
- 发版：`./bump-version.sh x.y.z`（VERSION、yh-app.json、前后端 package.json 一起改）→ 填 CHANGELOG → `./release.sh`

## 演示数据

第一次部署可用仓库里的演示课程（5 门 13 节，含模拟笔记与输出）：

```bash
bash scripts/seed-demo.sh ~/yihu-one-local/apps/learn/data
```

已有 learn.db 不会被覆盖，只在缺库时复制。
