-- 리뷰 반영 (11/28)
-- 1) 접근 해제 30일 뒤 초대 행(이메일·이름)도 함께 지운다 (§4.3)
create or replace function private.daily_cleanup() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.quiz_attempts where created_at < now() - interval '90 days';
  delete from public.playback_errors where created_at < now() - interval '90 days';
  delete from public.practice_items where practice_date < (now() at time zone 'Asia/Seoul')::date - interval '1 year';
  delete from public.auth_link_requests where requested_at < now() - interval '1 day';
  delete from public.invites i using public.profiles p
   where lower(i.email) = lower(p.email) and p.revoked_at < now() - interval '30 days';
  delete from auth.users u using public.profiles p
   where p.user_id = u.id and p.revoked_at < now() - interval '30 days';
end $$;
revoke execute on function private.daily_cleanup() from public, anon, authenticated;

-- 2) 같은 날 같은 기술은 한 줄만 (동시에 담아도 중복 행이 안 생기게)
create unique index practice_one_move_per_day on public.practice_items (practice_date, player_key, move_key);

-- 3) 끝냄 체크: 보낸 updatedAt이 서버 값과 다르면 충돌(PT409). 비교와 수정을 한 문장에서
drop function public.practice_set_done(uuid, boolean);
create function public.practice_set_done(item_id uuid, done boolean, expected timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if private.my_role() is null then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  update public.practice_items
     set done_by = case when done then (select auth.uid()) end,
         done_at = case when done then now() end
   where id = item_id and date_trunc('milliseconds', updated_at) = date_trunc('milliseconds', expected);
  if not found then
    if exists (select 1 from public.practice_items where id = item_id) then
      raise exception 'conflict' using errcode = 'PT409';
    end if;
    raise exception 'not found' using errcode = 'PT404';
  end if;
end $$;
revoke execute on function public.practice_set_done(uuid, boolean, timestamptz) from public, anon;
grant execute on function public.practice_set_done(uuid, boolean, timestamptz) to authenticated;

-- 4) 순서 바꾸기: 그날 항목을 잠그고 한 번에 0부터 다시 매긴다. 코치·관리자만(RLS update 정책 + 여기서 한 번 더)
create function public.practice_reorder(item_id uuid, to_pos int, expected timestamptz) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  d date;
  cur timestamptz;
begin
  if (select private.my_role()) not in ('coach', 'admin') then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select practice_date, updated_at into d, cur from public.practice_items where id = item_id;
  if d is null then raise exception 'not found' using errcode = 'PT404'; end if;
  perform 1 from public.practice_items where practice_date = d order by id for update;
  select updated_at into cur from public.practice_items where id = item_id;
  if date_trunc('milliseconds', cur) <> date_trunc('milliseconds', expected) then
    raise exception 'conflict' using errcode = 'PT409';
  end if;
  with others as (
    select id, row_number() over (order by position, updated_at) - 1 as rn
      from public.practice_items where practice_date = d and id <> item_id
  ), placed as (
    select id, case when rn >= greatest(0, to_pos) then rn + 1 else rn end as pos from others
    union all
    select item_id, least(greatest(0, to_pos), (select count(*) from others))
  )
  update public.practice_items p set position = placed.pos
    from placed where p.id = placed.id and p.position is distinct from placed.pos;
end $$;
revoke execute on function public.practice_reorder(uuid, int, timestamptz) from public, anon;
grant execute on function public.practice_reorder(uuid, int, timestamptz) to authenticated;
