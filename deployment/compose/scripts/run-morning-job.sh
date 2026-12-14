#!/usr/bin/env bash
# 아침 작업(prep-worker) 1회 실행. VM cron이 매일 부름 (등록은 Phase 3, 아래 crontab 줄 참고)
#   crontab: 0 23 * * * /home/ubuntu/workspace/mealprep/deployment/compose/scripts/run-morning-job.sh >> /home/ubuntu/morning-job.log 2>&1
#   (23:00 UTC = 08:00 KST. 서버 시간대가 UTC일 때. 다른 시간대면 CRON_TZ=Asia/Seoul 과 0 8 * * * 사용)
# 중복 실행은 앱의 작업 잠금(MORNING_JOB_LEASE_MINUTES)이 막고, 한 번 돌고 끝나는 컨테이너라 --rm 으로 정리됨
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
echo "[$(date -u +%FT%TZ)] morning job start"
docker compose --profile worker run --rm prep-worker
echo "[$(date -u +%FT%TZ)] morning job done"
