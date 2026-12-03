-- 마지막 관리자를 잃는 변경을 DB에서 막는다(두 관리자가 동시에 서로를 내려도 한쪽은 실패). PT409
create function private.keep_one_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.role = 'admin' and old.revoked_at is null and (new.role <> 'admin' or new.revoked_at is not null) then
    perform 1 from public.profiles where role = 'admin' and revoked_at is null for update;
    if not exists (select 1 from public.profiles where role = 'admin' and revoked_at is null and user_id <> old.user_id) then
      raise exception 'last admin' using errcode = 'PT409';
    end if;
  end if;
  return new;
end $$;
create trigger profiles_keep_one_admin before update on public.profiles for each row execute function private.keep_one_admin();
