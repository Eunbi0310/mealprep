#!/bin/sh
# 되살리기 연습 (NFR-A5: 한 달 1번). 지금 쓰는 DB에는 붙지 않음
# 잠깐 쓰는 postgres 컨테이너(네트워크 없음) 안에서만 돎: 백업을 되살려 표와 줄 수를 보여 줌
# 사용 (VM): docker run --rm --network none -v ~/backup/daily:/backup:ro -v ./backup:/opt/backup:ro \
#              --entrypoint sh postgres:18 /opt/backup/restore-check.sh [백업 이름]   (안 적으면 가장 새 것)
set -eu
ROOT="${BACKUP_ROOT:-/backup}"
name="${1:-$(ls "$ROOT" | grep -E '^20[0-9]{6}_[0-9]{6}$' | sort | tail -1)}"
[ -n "$name" ] && [ -d "$ROOT/$name" ] || { echo "[restore-check] 백업이 없음"; exit 1; }
(cd "$ROOT/$name" && sha256sum -c SHA256SUMS > /dev/null)

mkdir -p /tmp/in && cp "$ROOT/$name/db.dump" /tmp/in/db.dump
chown -R postgres /tmp/in
install -d -o postgres /tmp/pg
as() { gosu postgres "$@"; }
as initdb -D /tmp/pg -U check --auth=trust > /dev/null
as pg_ctl -D /tmp/pg -o "-c listen_addresses='' -k /tmp" -w start > /dev/null
export PGHOST=/tmp PGUSER=check
createdb restored
pg_restore --exit-on-error --no-owner --no-privileges -d restored /tmp/in/db.dump

q() { psql -d restored -Atc "$1" < /dev/null; }
tables=$(q "select table_schema||'.'||table_name from information_schema.tables where table_type='BASE TABLE' and table_schema not in ('pg_catalog','information_schema') order by 1")
[ -n "$tables" ] || { echo "[restore-check] 되살린 표가 없음"; exit 1; }
for t in $tables; do echo "$t $(q "select count(*) from $t")"; done
echo "[restore-check] $name 되살림 성공: 표 $(echo "$tables" | wc -l)개, 사진 $(tar -tzf "$ROOT/$name/photos.tar.gz" | grep -vc '/$' || true)장"
