#!/bin/sh
# 매일 03:30 KST(= 18:30 UTC) 백업. 실패해도 반복은 계속하고 로그에 남김 (healthcheck가 26시간 넘으면 비정상으로 봄)
# 첫 백업이 없으면 시작할 때 바로 한 번
set -u
log() { echo "[backup-loop] $(date -u +%Y-%m-%dT%H:%M:%SZ) $*"; }
run() { sh /opt/backup/backup.sh || log "백업 실패 (종료 코드 $?)"; }
trap 'log "종료 신호 받음"; exit 0' TERM INT

[ -f "${BACKUP_ROOT:-/backup}/.last-success" ] || run
while true; do
  now=$(date -u +%s)
  target=$(date -u -d "$(date -u +%Y-%m-%d) 18:30:00" +%s)
  [ "$now" -ge "$target" ] && target=$((target + 86400))
  log "다음 백업(03:30 KST)까지 $((target - now))초 대기"
  sleep $((target - now)) &
  wait $!
  run
done
