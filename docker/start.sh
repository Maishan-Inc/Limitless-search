#!/bin/sh
set -eu

backend_port="${PORT:-8888}"
web_port="${WEB_PORT:-3200}"
api_base="${NEXT_PUBLIC_API_BASE:-http://127.0.0.1:$backend_port}"

# Only the full-text service on the Compose network shares its generated token.
if [ "${NOVEL_FULLTEXT_API_URL:-}" = "http://fanqie-fulltext:18921" ] && [ -z "${NOVEL_FULLTEXT_API_TOKEN:-}" ]; then
  NOVEL_FULLTEXT_API_TOKEN=$(cat /run/fanqie-auth/token)
  export NOVEL_FULLTEXT_API_TOKEN
fi

manga_pid=""
if [ "${MANGA_PROXY+x}" != x ]; then
  case "${PROXY:-}" in
    socks5://*|socks5h://*) MANGA_PROXY="" ;;
    *) MANGA_PROXY="${PROXY:-}" ;;
  esac
  export MANGA_PROXY
fi
if [ -z "${MANGA_NODE_URL:-}" ]; then
  MANGA_NODE_KEY=$(node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("base64url"))')
  MANGA_ACCESS_KEY="$MANGA_NODE_KEY" MANGA_ACCESS_PORT=61912 node /app/manga-node.cjs &
  manga_pid=$!
  export MANGA_NODE_KEY MANGA_NODE_LOOPBACK=1 MANGA_NODE_URL=http://127.0.0.1:61912
fi

/app/pansou &
backend_pid=$!

cd /app/web
NEXT_PUBLIC_API_BASE="$api_base" PORT="$web_port" HOSTNAME="${HOSTNAME:-0.0.0.0}" node bootstrap.js &
web_pid=$!

shutdown() {
  for pid in "$web_pid" "$backend_pid" $manga_pid; do kill -TERM "$pid" 2>/dev/null || true; done
  wait "$web_pid" "$backend_pid" $manga_pid 2>/dev/null || true
}

trap 'shutdown; exit 0' INT TERM

while true; do
  for pid in "$web_pid" "$backend_pid" $manga_pid; do
    if ! kill -0 "$pid" 2>/dev/null; then
      status=0
      wait "$pid" || status=$?
      shutdown
      exit "$status"
    fi
  done
  sleep 1
done
