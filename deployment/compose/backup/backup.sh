#!/bin/sh
# 백업 한 번: DB 전체(pg_dump) + 챌린지·프로필 사진(tar). /backup/{날짜_시각}/ 에 둠 (NFR-A5: 하루 1번, 14일 보관)
# - .making 자리에 다 만들고 읽히는지 본 뒤 이름을 바꿈 → 만들다 만 백업이 정상처럼 남지 않음
# - 14일 지난 백업은 새 백업이 성공한 뒤에만 지움 → 백업이 계속 실패해도 마지막 백업은 남음 (사용자 승인 2026-12-15)
set -eu
umask 077
ROOT="${BACKUP_ROOT:-/backup}"
KEEP_DAYS=14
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

# 이름(만든 날짜_시각)이 14일 전보다 이른 백업만, 우리가 만든 파일 3개만 지움. 다른 파일이 있으면 폴더는 남김
cutoff="$(date -u -d "+9 hours -$KEEP_DAYS days" +%Y%m%d%H%M%S)"
for dir in "$ROOT"/20[0-9][0-9][0-9][0-9][0-9][0-9]_[0-9][0-9][0-9][0-9][0-9][0-9]; do
  [ -d "$dir" ] || continue
  made="$(basename "$dir" | tr -d _)"
  [ "$made" -lt "$cutoff" ] || continue
  rm -f "$dir/db.dump" "$dir/photos.tar.gz" "$dir/SHA256SUMS"
  if rmdir "$dir"; then echo "[backup] ${KEEP_DAYS}일 지나 지움 $(basename "$dir")"; else echo "[backup] 다른 파일이 있어 폴더는 남김 $(basename "$dir")"; fi
done
