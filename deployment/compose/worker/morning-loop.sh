#!/bin/sh
# prep-worker 아침 작업 반복: 매일 08:00 KST에 `python -m mealprep.prep.worker morning` 실행 (판 끝 확정 마감, ADR-020)
# KST는 UTC+9, 서머타임 없음 -> 08:00 KST = 23:00 UTC. 컨테이너 TZ는 UTC 그대로 (앱이 KST를 계산)
# 작업이 실패해도 루프는 계속함. MORNING_RUN_ON_START=1이면 시작 직후 한 번 더 실행 (기본 0)
set -u

RUN_UTC_TIME="23:00:00"

log() { echo "[morning-loop] $(date -u +%Y-%m-%dT%H:%M:%SZ) $*"; }

next_epoch() {
  now=$(date -u +%s)
  target=$(date -u -d "$(date -u +%Y-%m-%d) ${RUN_UTC_TIME}" +%s)
  if [ "$now" -ge "$target" ]; then
    target=$((target + 86400))
  fi
  echo "$target"
}

run_job() {
  log "morning 시작"
  python -m mealprep.prep.worker morning
  log "morning 종료 코드 $?"
}

trap 'log "종료 신호 받음"; exit 0' TERM INT

if [ "${MORNING_RUN_ON_START:-0}" = "1" ]; then
  run_job
fi

while true; do
  target=$(next_epoch)
  wait_sec=$((target - $(date -u +%s)))
  [ "$wait_sec" -lt 1 ] && wait_sec=1
  log "다음 실행(08:00 KST)까지 ${wait_sec}초 대기"
  sleep "$wait_sec" &
  wait $!
  run_job
done
