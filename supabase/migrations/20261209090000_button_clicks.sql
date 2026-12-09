-- 랜딩페이지 버튼 누른 수 기록 (수요 확인용)
-- 누가 눌렀는지는 남기지 않음: 버튼 이름·자리·페이지·시각만
-- 누구나(공개용 키) 한 줄 넣기만 가능, 읽기·고치기·지우기는 막음 → 숫자는 Supabase 화면이나 비밀 키로만 봄

create table if not exists public.button_clicks (
  id         bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  button     text not null check (char_length(button) between 1 and 40),
  place      text not null check (char_length(place) between 1 and 20),
  page       text not null default 'landing' check (char_length(page) between 1 and 40)
);

comment on table public.button_clicks is '랜딩페이지 버튼 누른 기록 (익명). place: top 맨 위 메뉴, hero 첫 화면, bottom 맨 아래';

alter table public.button_clicks enable row level security;

revoke all on public.button_clicks from anon, authenticated;
grant insert (button, place, page) on public.button_clicks to anon;

drop policy if exists "누구나 버튼 기록 한 줄 넣기" on public.button_clicks;
create policy "누구나 버튼 기록 한 줄 넣기"
  on public.button_clicks
  for insert
  to anon
  with check (true);

-- 버튼별·자리별 날마다 누른 수 (Supabase 표 화면에서 보기용, 공개 키로는 못 봄)
create or replace view public.button_clicks_daily
with (security_invoker = true) as
select
  (created_at at time zone 'Asia/Seoul')::date as day,
  page,
  place,
  button,
  count(*) as clicks
from public.button_clicks
group by 1, 2, 3, 4
order by 1 desc, 5 desc;

revoke all on public.button_clicks_daily from anon, authenticated;
