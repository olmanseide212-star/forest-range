#!/bin/bash
set -eu
cd "$(dirname "$0")"
root="$(pwd -P)"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
port=4387
url="http://127.0.0.1:$port/?view=3d"
label="local.pine-range.web.$port"
domain="gui/$(id -u)"
job="$domain/$label"
state="${PINE_RANGE_STATE_DIR:-$HOME/Library/Caches/local.pine-range}"
plist="$state/$label.plist"

ready() {
  /usr/bin/curl -fsS --max-time 1 "$url" 2>/dev/null | /usr/bin/grep -q 'PINE RANGE'
}

open_range() {
  if [ "${1:-}" != "--serve-only" ]; then
    if [ -d "/Applications/Google Chrome.app" ]; then
      /usr/bin/open -a "Google Chrome" "$url"
    else
      /usr/bin/open "$url"
    fi
  fi
  echo "松林靶场已启动：$url"
}

if [ ! -r "$root/dist/index.html" ]; then
  echo '找不到已构建的页面。请使用预构建 ZIP，或在本目录运行 npm ci 和 npm run build。' >&2
  exit 1
fi

if [ "${1:-}" = "--stop" ]; then
  /bin/launchctl bootout "$job" 2>/dev/null || true
  exit 0
fi

needs_bootstrap=0
if ! /bin/launchctl print "$job" >/dev/null 2>&1; then
  needs_bootstrap=1
elif ! /bin/launchctl print "$job" 2>/dev/null | /usr/bin/grep -Fq "$root/serve.mjs"; then
  /bin/launchctl bootout "$job" 2>/dev/null || true
  sleep 0.2
  needs_bootstrap=1
fi

if [ "$needs_bootstrap" -eq 1 ]; then
  if command -v node >/dev/null; then
    args=("$(command -v node)" "$root/serve.mjs" "$port")
  elif command -v python3 >/dev/null && python3 -c 'import http.server' >/dev/null 2>&1; then
    args=("$(command -v python3)" -m http.server "$port" --bind 127.0.0.1 --directory "$root/dist")
  else
    echo '需要 Node.js 或 Python 3 来启动本地服务。' >&2
    exit 1
  fi

  mkdir -p "$state"
  next_plist="$(mktemp "$state/agent.XXXXXX")"
  trap 'rm -f "$next_plist"' EXIT
  /usr/bin/plutil -create xml1 "$next_plist"
  /usr/bin/plutil -insert Label -string "$label" "$next_plist"
  /usr/bin/plutil -insert ProgramArguments -json '[]' "$next_plist"
  for i in "${!args[@]}"; do
    /usr/bin/plutil -insert "ProgramArguments.$i" -string "${args[i]}" "$next_plist"
  done
  /usr/bin/plutil -insert KeepAlive -bool YES "$next_plist"
  /usr/bin/plutil -insert ThrottleInterval -integer 5 "$next_plist"
  /usr/bin/plutil -insert StandardOutPath -string "$state/server.log" "$next_plist"
  /usr/bin/plutil -insert StandardErrorPath -string "$state/server.log" "$next_plist"
  mv -f "$next_plist" "$plist"

  if ! /bin/launchctl bootstrap "$domain" "$plist" && ! /bin/launchctl print "$job" >/dev/null 2>&1; then
    echo '无法注册 macOS 后台服务，请从登录后的 macOS 桌面重新打开启动脚本。' >&2
    exit 1
  fi
fi

for attempt in {1..50}; do
  if ready; then
    open_range "${1:-}"
    exit 0
  fi
  sleep 0.2
done

echo "后台服务未能提供靶场页面，可查看 $state/server.log。" >&2
exit 1
