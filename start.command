#!/bin/bash
set -eu
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
port=4387
url="http://127.0.0.1:$port/"
if curl -fsS "$url" 2>/dev/null | grep -q 'PINE RANGE'; then
  open -a 'Google Chrome' "$url"
  exit
fi
if ! command -v node >/dev/null; then
  if ! command -v python3 >/dev/null || ! python3 -c 'import http.server' >/dev/null 2>&1; then
    echo '需要 Node.js 或 Python 3 运行本地服务器。详见 README.md。'
    read -r -p '按回车关闭窗口。' || true
    exit 1
  fi
fi
if command -v node >/dev/null; then
  node serve.mjs "$port" &
else
  python3 -m http.server "$port" --bind 127.0.0.1 --directory dist &
fi
server_pid=$!
trap 'kill "$server_pid" 2>/dev/null || true' EXIT
for attempt in {1..40}; do
  kill -0 "$server_pid" 2>/dev/null || break
  if curl -fsS "$url" 2>/dev/null | grep -q 'PINE RANGE'; then
    open -a 'Google Chrome' "$url"
    echo '松林靶场正在运行。关闭此终端即可停止。'
    wait "$server_pid"
    exit
  fi
  sleep 0.2
done
echo '未能启动松林靶场。请检查终端输出或按照 README.md 手动启动。'
read -r -p '按回车关闭窗口。' || true
exit 1
