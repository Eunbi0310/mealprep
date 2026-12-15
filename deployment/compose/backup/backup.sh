#!/bin/sh
# 백업 한 번: DB 전체(pg_dump) + 챌린지·프로필 사진(tar). /backup/{날짜_시각}/ 에 둠 (NFR-A5: 하루 1번)
# - .making 자리에 다 만들고 읽히는지 본 뒤 이름을 바꿈 → 만들다 만 백업이 정상처럼 남지 않음
# - 이 스크립트는 아무것도 지우지 않음. 14일 지난 백업 정리는 아직 없음 (사용자 확인 뒤 정함)
set -eu
umask 077
ROOT="${BACKUP_ROOT:-/backup}"
name="$(date -u -d '+9 hours' +%Y%m%d_%H%M%S)"
work="$ROOT/.making"
mkdir -p "$work"

pg_dump -Fc -f "$work/db.dump"
pg_restore --list "$work/db.dump" > /dev/null
tar -czf "$work/photos.tar.gz" -C "${PHOTO_DIR:-/data/photos}" .
tar -tzf "$work/photos.tar.gz" > /dev/null
(cd "$work" && sha256sum db.dump photos.tar.gz > SHA256SUMS)
mv "$work" "$ROOT/$name"
touch "$ROOT/.last-success"
echo "[backup] 성공 $name 크기 $(du -sh "$ROOT/$name" | cut -f1)"
