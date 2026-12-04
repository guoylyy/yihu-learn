#!/bin/bash
# 把仓库里的演示课程（5 门 / 13 节）灌进平台运行目录，给第一次打开的人一点内容。
# 用法：bash scripts/seed-demo.sh [目标目录]
#   默认目标 ~/yihu-one-local/apps/learn/data（平台给 learn 应用建的绑定目录）
#   已有 learn.db 不会被覆盖（避免冲掉真实学习记录）；只补媒体文件。
set -e
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/data"
DST="${1:-$HOME/yihu-one-local/apps/learn/data}"

[ -d "$SRC/media" ] || { echo "仓库里没有 data/media，先放课程文件或跳过这一步"; exit 1; }
mkdir -p "$DST/media"
cp -R "$SRC/media/." "$DST/media/"

if [ -f "$SRC/learn.db" ]; then
  if [ -f "$DST/learn.db" ]; then
    echo "已经存在 $DST/learn.db，保留现有学习记录，只补媒体"
  else
    cp "$SRC/learn.db" "$DST/learn.db"
    echo "已复制演示库（模拟笔记 / 输出 / 进度）"
  fi
fi
echo "完成：$DST（打开应用点「重新扫描」即可看到课程）"
