-- 랜딩페이지 출시 알림 신청 (수요 확인용, 2026-12-14부터 버튼 누른 수 대신 이 표로 셈)
-- 모으는 것: 이메일 1개 + 동의 여부·동의 문구 판 + 신청한 자리. 이름·전화·IP·기기는 남기지 않음
-- 누구나(공개용 키) 한 줄 넣기만 가능, 읽기·고치기·지우기는 막음 → 명단은 Supabase 화면이나 비밀 키로만 봄
-- 쓰는 곳: 정식 출시 알림 한 번. 보내고 나면 지움 (늦어도 2027-06-30, 랜딩 동의 문구와 같게)

create table if not exists public.prelaunch_signups (
  id              bigint generated always as identity primary key,
  created_at      timestamptz not null default now(),
  email           text not null
                  check (char_length(email) between 6 and 254
                         and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  agreed          boolean not null check (agreed),
  consent_version text not null default '2026-12-14' check (char_length(consent_version) between 1 and 20),
  place           text not null default 'final' check (char_length(place) between 1 and 20),
  page            text not null default 'landing' check (char_length(page) between 1 and 40)
);

-- 같은 이메일은 한 번만 (대소문자·앞뒤 빈칸 무시)
create unique index if not exists prelaunch_signups_email_key
  on public.prelaunch_signups (lower(btrim(email)));

comment on table public.prelaunch_signups is
  '랜딩 출시 알림 신청 명단. 출시 알림 한 번 보내고 지움(늦어도 2027-06-30). place: final 마지막 구역';

alter table public.prelaunch_signups enable row level security;

revoke all on public.prelaunch_signups from anon, authenticated;
grant insert (email, agreed, consent_version, place, page) on public.prelaunch_signups to anon;

drop policy if exists "누구나 알림 신청 한 줄 넣기" on public.prelaunch_signups;
create policy "누구나 알림 신청 한 줄 넣기"
  on public.prelaunch_signups
  for insert
  to anon
  with check (agreed);

-- 날마다 신청 수 (이메일은 빼고 숫자만, Supabase 표 화면에서 보기용, 공개 키로는 못 봄)
create or replace view public.prelaunch_signups_daily
with (security_invoker = true) as
select
  (created_at at time zone 'Asia/Seoul')::date as day,
  page,
  place,
  count(*) as signups
from public.prelaunch_signups
group by 1, 2, 3
order by 1 desc;

revoke all on public.prelaunch_signups_daily from anon, authenticated;
