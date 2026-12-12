#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
usage="usage: [FORCE=1] deploy.sh web <tag>"
[ "${1:-}" = web ] || { echo "$usage" >&2; exit 2; }
new=${2:?$usage}
# tag đi vào tags.env: chặn ký tự lạ, xuống dòng (chèn được biến khác)
[[ $new =~ ^[A-Za-z0-9_.-]{1,128}$ ]] || { echo "invalid tag: $new" >&2; exit 2; }
# CD giữ sẵn khoá này quanh git checkout (DEPLOY_LOCKED=1); chạy tay thì tự khoá để không chồng lên CD
if [ -z "${DEPLOY_LOCKED:-}" ]; then exec 9>.lock; flock 9; fi
dc() { docker compose -f docker-compose.yml --env-file .env --env-file tags.env "$@"; }
# luôn kéo lại: chạy lại cùng một tag phải lấy được image mới đẩy đè lên tag đó (PULL=missing khi thử với image build tại máy)
pull=${PULL:-always}
# như compose: biến shell thắng .env
env_var() { local v; v=$(printenv "$1" || sed -n "s/^$1=//p" .env 2>/dev/null | tail -n 1); echo "$v"; }
domain=$(env_var WEB_DOMAIN)
port=$(env_var HTTP_PORT)
site=${domain:+https://$domain/}
site=${site:-http://localhost:${port:-80}/}
# healthcheck chỉ biết Caddy đã nạp config; còn phải thấy site thật trả về app (TLS, root, dist)
serves() { local body; body=$(curl -fsS --max-time 5 "$site") && [[ $body == *'<div id="root"'* ]]; }
healthy() {
  local end=$((SECONDS + 120))
  until [ "$(docker inspect -f '{{.State.Health.Status}}' "$(dc ps -q web)" 2>/dev/null)" = healthy ] && serves; do
    [ "$SECONDS" -lt "$end" ] || return 1
    sleep 5
  done
}

old=$(sed -n 's/^WEB_TAG=//p' tags.env 2>/dev/null || true)
is_commit() { git cat-file -e "$1^{commit}" 2>/dev/null; }
# chạy lại một run CD cũ không được âm thầm lùi phiên bản; rollback có chủ đích thì FORCE=1
if [ -z "${FORCE:-}" ] && [ -n "$old" ] && [ "$new" != "$old" ] &&
  is_commit "$new" && is_commit "$old" && git merge-base --is-ancestor "$new" "$old"; then
  echo "skip web $new: older than running $old (FORCE=1 to roll back)"
  exit 0
fi
echo "WEB_TAG=$new" > tags.env
if dc up -d --pull "$pull" web && healthy; then
  echo "deployed web $new"
else
  echo "deploy of web $new failed, rolling back to ${old:-nothing}" >&2
  echo "WEB_TAG=$old" > tags.env
  [ -n "$old" ] && dc up -d web
  exit 1
fi
