-- ULSAN 분석 결과 앱: 테이블·권한 규칙(RLS)·자동 삭제
-- 기준: PRD §4.3(보관·삭제), §4.5(인가 표), §5.2(스키마)
-- 분석 결과 자체는 테이블에 넣지 않는다(Storage 파일). 여기는 버전 기록과 사용자가 만드는 기록만.

-- ───────── 타입·테이블 (§5.2 그대로) ─────────
create type public.app_role as enum ('player', 'coach', 'admin');

create table public.profiles (
  user_id uuid primary key references auth.users on delete cascade,
  email text not null unique,
  name text not null,
  role public.app_role not null default 'player',
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.invites (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  name text not null,
  role public.app_role not null,
  invited_by uuid references public.profiles(user_id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);
create index invites_invited_by on public.invites (invited_by);

create table public.data_versions (
  id uuid primary key default gen_random_uuid(),
  data_version text not null,
  status text not null check (status in ('validated', 'failed')),
  is_active boolean not null default false,
  is_sample boolean not null,
  storage_prefix text not null,
  report jsonb not null,
  note text,
  uploaded_by uuid references public.profiles(user_id) on delete set null,
  created_at timestamptz not null default now(),
  activated_at timestamptz,
  check (not is_active or status = 'validated')
);
create unique index one_active_version on public.data_versions (is_active) where is_active;
create unique index one_validated_per_version on public.data_versions (data_version) where status = 'validated';
create index data_versions_uploaded_by on public.data_versions (uploaded_by);

create table public.memos (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('move', 'clip')),
  player_key text not null,
  move_key text not null,
  clip_id text,
  body text not null check (char_length(body) between 1 and 1000),
  author_id uuid references public.profiles(user_id) on delete set null,
  data_version text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((target_type = 'clip') = (clip_id is not null))
);
create index memos_target on public.memos (player_key, move_key);
create index memos_author on public.memos (author_id);

create table public.practice_items (
  id uuid primary key default gen_random_uuid(),
  practice_date date not null,
  position int not null,
  player_key text not null,
  move_key text not null,
  clip_ids text[] not null default '{}',
  goal text check (goal is null or char_length(goal) <= 200),
  source text not null default 'manual' check (source in ('manual', 'quiz')),
  added_by uuid references public.profiles(user_id) on delete set null,
  done_by uuid references public.profiles(user_id) on delete set null,
  done_at timestamptz,
  updated_at timestamptz not null default now()
);
create index practice_by_date on public.practice_items (practice_date, position);
create index practice_added_by on public.practice_items (added_by);
create index practice_done_by on public.practice_items (done_by);

create table public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(user_id) on delete cascade,
  clip_id text not null,
  kind text not null check (kind in ('next_move', 'counter')),
  choice text not null,
  answer text not null,
  correct boolean not null,
  data_version text not null,
  created_at timestamptz not null default now()
);
create index quiz_by_user on public.quiz_attempts (user_id, created_at desc);
create index quiz_created on public.quiz_attempts (created_at);

create table public.app_settings (
  id int primary key default 1 check (id = 1),
  memo_enabled boolean not null default true
);
insert into public.app_settings (id) values (1);

create table public.playback_errors (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles(user_id) on delete set null,
  clip_id text not null,
  video_key text not null,
  code int not null,
  data_version text not null,
  created_at timestamptz not null default now()
);
create index playback_errors_user on public.playback_errors (user_id);
create index playback_errors_created on public.playback_errors (created_at);

create table public.auth_link_requests (
  email text not null,
  requested_at timestamptz not null default now()
);
create index auth_link_requests_email on public.auth_link_requests (email, requested_at);

-- ───────── 수정 시각 자동 갱신 ─────────
create function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger memos_touch before update on public.memos for each row execute function public.touch_updated_at();
create trigger practice_touch before update on public.practice_items for each row execute function public.touch_updated_at();

-- ───────── 권한 판단 함수 (API에 노출되지 않는 private 스키마) ─────────
-- 접근 해제(revoked_at)된 사용자는 역할이 null → 모든 정책에서 거부된다
create schema if not exists private;
grant usage on schema private to authenticated;

create function private.my_role() returns public.app_role
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p
  where p.user_id = (select auth.uid()) and p.revoked_at is null
$$;

create function private.memo_enabled() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select s.memo_enabled from public.app_settings s where s.id = 1), false)
$$;

revoke execute on function private.my_role() from public, anon;
revoke execute on function private.memo_enabled() from public, anon;
grant execute on function private.my_role() to authenticated;
grant execute on function private.memo_enabled() to authenticated;

-- ───────── RLS: §4.5 인가 표 ─────────
alter table public.profiles enable row level security;
alter table public.invites enable row level security;
alter table public.data_versions enable row level security;
alter table public.memos enable row level security;
alter table public.practice_items enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.app_settings enable row level security;
alter table public.playback_errors enable row level security;
alter table public.auth_link_requests enable row level security;

-- 로그인 안 한 요청(anon)은 어떤 테이블도 못 쓴다
revoke all on all tables in schema public from anon;

-- profiles: 자기 행, 관리자는 전부. 초대·역할 변경은 서버(관리자 확인 후 서비스 키)에서 한다
create policy profiles_select on public.profiles for select to authenticated
  using (user_id = (select auth.uid()) or (select private.my_role()) = 'admin');
create policy profiles_admin_update on public.profiles for update to authenticated
  using ((select private.my_role()) = 'admin') with check ((select private.my_role()) = 'admin');

-- invites: 관리자만
create policy invites_admin on public.invites for all to authenticated
  using ((select private.my_role()) = 'admin') with check ((select private.my_role()) = 'admin');

-- data_versions: 활성 버전은 모두 읽기, 나머지·쓰기는 관리자
create policy versions_select on public.data_versions for select to authenticated
  using ((is_active and (select private.my_role()) is not null) or (select private.my_role()) = 'admin');
create policy versions_admin_write on public.data_versions for all to authenticated
  using ((select private.my_role()) = 'admin') with check ((select private.my_role()) = 'admin');

-- memos: 읽기 = 메모 켜짐일 때(관리자는 항상)
create policy memos_select on public.memos for select to authenticated
  using ((select private.my_role()) = 'admin'
      or ((select private.my_role()) is not null and (select private.memo_enabled())));
-- 작성 = 코치(메모 켜짐), 관리자. 작성자는 본인으로만
create policy memos_insert on public.memos for insert to authenticated
  with check (author_id = (select auth.uid())
      and ((select private.my_role()) = 'admin'
        or ((select private.my_role()) = 'coach' and (select private.memo_enabled()))));
-- 수정·삭제 = 코치는 자기 메모만(메모 켜짐), 관리자는 전부
create policy memos_update on public.memos for update to authenticated
  using ((select private.my_role()) = 'admin'
      or ((select private.my_role()) = 'coach' and (select private.memo_enabled()) and author_id = (select auth.uid())))
  with check ((select private.my_role()) = 'admin'
      or ((select private.my_role()) = 'coach' and author_id = (select auth.uid())));
create policy memos_delete on public.memos for delete to authenticated
  using ((select private.my_role()) = 'admin'
      or ((select private.my_role()) = 'coach' and (select private.memo_enabled()) and author_id = (select auth.uid())));

-- practice_items: 읽기·담기 = 모두. 순서 변경 = 코치·관리자. 삭제 = 코치·관리자, 선수는 자기가 담은 것만
-- 끝냄 체크는 선수도 하므로 아래 함수(practice_set_done)로만 한다
create policy practice_select on public.practice_items for select to authenticated
  using ((select private.my_role()) is not null);
create policy practice_insert on public.practice_items for insert to authenticated
  with check ((select private.my_role()) is not null and added_by = (select auth.uid())
      and done_by is null and done_at is null);
create policy practice_update on public.practice_items for update to authenticated
  using ((select private.my_role()) in ('coach', 'admin'))
  with check ((select private.my_role()) in ('coach', 'admin'));
create policy practice_delete on public.practice_items for delete to authenticated
  using ((select private.my_role()) in ('coach', 'admin')
      or ((select private.my_role()) = 'player' and added_by = (select auth.uid())));

create function public.practice_set_done(item_id uuid, done boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.my_role() is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.practice_items
     set done_by = case when done then (select auth.uid()) end,
         done_at = case when done then now() end
   where id = item_id;
end $$;
revoke execute on function public.practice_set_done(uuid, boolean) from public, anon;
grant execute on function public.practice_set_done(uuid, boolean) to authenticated;

-- quiz_attempts: 읽기 = 자기 것, 관리자는 전부. 쓰기는 서버가 정답을 판정한 뒤 서비스 키로만(클라이언트 정답 값을 믿지 않음)
create policy quiz_select on public.quiz_attempts for select to authenticated
  using (((select private.my_role()) is not null and user_id = (select auth.uid()))
      or (select private.my_role()) = 'admin');

-- app_settings: 읽기 = 모두, 바꾸기 = 관리자
create policy settings_select on public.app_settings for select to authenticated
  using ((select private.my_role()) is not null);
create policy settings_admin_update on public.app_settings for update to authenticated
  using ((select private.my_role()) = 'admin') with check ((select private.my_role()) = 'admin');

-- playback_errors: 쓰기 = 본인 이름으로, 읽기 = 관리자
create policy playback_insert on public.playback_errors for insert to authenticated
  with check ((select private.my_role()) is not null and user_id = (select auth.uid()));
create policy playback_admin_select on public.playback_errors for select to authenticated
  using ((select private.my_role()) = 'admin');

-- auth_link_requests: 정책 없음 = 서버(서비스 키)만 쓴다

-- 메모·연습 목록에 작성자 이름을 보이기 위한 함수. 이메일은 내주지 않는다
create function public.member_names() returns table (user_id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select p.user_id, p.name from public.profiles p
  where private.my_role() is not null
$$;
revoke execute on function public.member_names() from public, anon;
grant execute on function public.member_names() to authenticated;

-- ───────── 자동 삭제 (§4.3, 매일 04:00 KST = 19:00 UTC) ─────────
create function private.daily_cleanup() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.quiz_attempts where created_at < now() - interval '90 days';
  delete from public.playback_errors where created_at < now() - interval '90 days';
  delete from public.practice_items where practice_date < (now() at time zone 'Asia/Seoul')::date - interval '1 year';
  delete from public.auth_link_requests where requested_at < now() - interval '1 day';
  -- 접근 해제 30일 지난 계정: 로그인 계정을 지우면 profiles가 함께 지워지고 메모·연습 목록 작성자는 null(삭제된 사용자)
  delete from auth.users u using public.profiles p
   where p.user_id = u.id and p.revoked_at < now() - interval '30 days';
end $$;
revoke execute on function private.daily_cleanup() from public, anon, authenticated;

create extension if not exists pg_cron;
select cron.schedule('ulsan-daily-cleanup', '0 19 * * *', $$select private.daily_cleanup()$$);
