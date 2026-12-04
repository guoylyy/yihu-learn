# 以虎 One 按 yh-app.json 构建这个镜像：一个容器，后端顺带托管前端构建产物。
# 数据（SQLite 库、默认媒体目录）都在 /data（平台绑定挂载 apps/learn/data）。
# 慢网络：docker build --build-arg NPM_REGISTRY=https://registry.npmmirror.com \
#   --build-arg PRISMA_ENGINES_MIRROR=https://registry.npmmirror.com/-/binary/prisma .
ARG NODE_IMAGE=node:24-alpine

# ---- 前端 ----
FROM ${NODE_IMAGE} AS web
ARG NPM_REGISTRY=
WORKDIR /src
COPY frontend/package*.json ./
RUN if [ -n "$NPM_REGISTRY" ]; then npm config set registry "$NPM_REGISTRY"; fi && npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# ---- 后端 + 前端构建产物 ----
FROM ${NODE_IMAGE}
ARG NPM_REGISTRY=
ARG PRISMA_ENGINES_MIRROR=
WORKDIR /app
COPY backend/package*.json ./
COPY backend/prisma ./prisma/
RUN if [ -n "$NPM_REGISTRY" ]; then npm config set registry "$NPM_REGISTRY"; fi \
 && if [ -z "$PRISMA_ENGINES_MIRROR" ]; then unset PRISMA_ENGINES_MIRROR; fi \
 && npm ci --omit=dev --no-audit --no-fund \
 && npx prisma generate
COPY backend/scripts ./scripts/
COPY backend/src ./src/
COPY --from=web /src/dist ./public
# 以 root 启动：/data 是宿主机 mkdir 出来的绑定挂载（属主 root），USER node 写不进去
ENV NODE_ENV=production PORT=3020 STATIC_DIR=/app/public DATA_DIR=/data
EXPOSE 3020
CMD ["sh", "-c", "node scripts/prisma.mjs migrate deploy && node src/index.js"]
