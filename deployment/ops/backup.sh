#!/bin/sh
# 무료 배포 백업 한 번: DB 전체(사진 포함)를 /out/db.dump로 받고, 네트워크 없는 임시 DB에 되살려 봄
# postgres:18 이미지 안에서 돎. DATABASE_URL이 필요함. 주소·내용은 화면에 찍지 않음
set -eu
pg_dump --dbname="$DATABASE_URL" -Fc --no-owner --no-privileges -n prep -f /out/db.dump
install -d -o postgres /tmp/pg
gosu postgres initdb -D /tmp/pg -U check --auth=trust > /dev/null
gosu postgres pg_ctl -D /tmp/pg -o "-c listen_addresses='' -k /tmp" -w start > /dev/null
unset DATABASE_URL
export PGHOST=/tmp PGUSER=check
createdb restored
pg_restore --exit-on-error --no-owner --no-privileges -d restored /out/db.dump
tables=$(psql -d restored -Atc "select count(*) from information_schema.tables where table_schema = 'prep'")
[ "$tables" -gt 0 ] || { echo "[backup] 되살린 표가 없음"; exit 1; }
members=$(psql -d restored -Atc "select count(*) from prep.members")
echo "[backup] 성공: 표 ${tables}개, 회원 ${members}명, $(du -h /out/db.dump | cut -f1)"
