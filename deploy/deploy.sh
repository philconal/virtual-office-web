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
healthy() {
  for _ in $(seq 24); do
    [ "$(docker inspect -f '{{.State.Health.Status}}' "$(dc ps -q web)" 2>/dev/null)" = healthy ] && return
    sleep 5
  done
  return 1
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
