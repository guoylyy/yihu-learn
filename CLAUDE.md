# CLAUDE.md

课程学习空间：以虎 One 上的代码应用（`code: learn`，不能改）。先读 `README.md` 和 `docs/使用说明.md`；平台接入规则在 `../yihu-one/docs/应用接入规范.md`；设计稿 `design-learn-space.md`（规划与设计 v1，以它为准；不在本仓库）。

## 常用命令

```bash
cd backend && npm test                          # node:test，每个测试文件一个临时 SQLite 库
cd backend && npm run dev                       # :3020
cd backend && npm run db -- migrate dev --name <名称>   # 改 schema.prisma 后；迁移文件要提交（不要直接调 npx prisma，库路径由 scripts/prisma.mjs 算）
cd frontend && npm run build && npm run preview # :5200
cd ~/yihu-one-local && ./yh check ~/Develop/yihu/yihu-learn --strict   # 要 8 通过 0 警告
./bump-version.sh 0.2.0                         # 改版本号只用它（VERSION / yh-app.json / 前后端 package.json）
```

## 约定

1. **库是 SQLite**，路径只在 `src/lib/env.js` 算（`DATA_DIR/learn.db`，连接串放 `LEARN_DB_URL`）；平台注入的 `DATABASE_URL`（MySQL）不用。表结构改动向前兼容（先加后删）
2. **单人模式**：所有表都有 `userId`，v0.1 固定 `OWNER = 1`（`lib/prisma.js`）；v0.4 多用户时换成平台 user.id，不要再写死别的地方
3. 路由保持薄：`wrap(req => svc.fn(...))`；纯逻辑放 `lib/`（推荐规则、连续天数、Range、读时长、模板），改了补对应测试
4. **AI 一律走 `services/ai.js` 的 `withFallback`**：没配模型或失败都返回规则 / 模板结果 + `notice`，绝不 500。AI 不决定推哪节，只改写理由
5. **完成只记一次**：用 `claimCompletion`（`completedAt IS NULL` 条件更新），不要先读后写——结尾处 pause / ended 两个上报是并发的
6. 设置都在 `Setting` 表（`services/settings.js`），**不写 .env**；七牛 AK/SK 也在这里，SK 不回给前端
7. 媒体文件只经 `/api/media/:id` 出去（`resolveInside` 防越出媒体目录），必须支持 Range
8. MCP 工具在 `src/mcp.js` 的 `TOOLS`：名字动宾 snake_case，description 写清「什么时候用 / 参数 / 返回」；只读的标 `readOnlyHint`；写工具要能去重（`dedupe_key`）
9. **VI**：颜色只来自 `frontend/src/yh-vi.css`（`npm run sync-vi`，勿手改）；其他文件不写任何颜色值（`grep -rE '#[0-9a-fA-F]{3,6}'` 只能命中令牌文件）。无渐变、无阴影、不用 emoji 当图标（图标在 `components/Icon.vue` 手画）
10. **手机优先**：能点的 ≥44px，用局部 class（`.tap` `.tap-input` `.text-link` `.icon-btn`）抬，不全局覆盖 Element、不用 `size="small"`；375 首屏到第一条内容 ≤480px、常驻可点 ≤7 个；表单动作用标题右侧文字链
11. 前端请求、链接用相对路径（`api/x`），路由用 hash：应用挂在 `/apps/learn/` 下
12. `src/lib/yh-one.mjs` 是平台 SDK 副本，以平台仓库为准，不要在这里改
