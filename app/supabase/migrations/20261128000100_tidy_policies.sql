-- data_versions: 읽기 정책이 둘 겹치지 않게 관리자 쓰기를 동작별로 나눈다
drop policy versions_admin_write on public.data_versions;
create policy versions_admin_insert on public.data_versions for insert to authenticated
  with check ((select private.my_role()) = 'admin');
create policy versions_admin_update on public.data_versions for update to authenticated
  using ((select private.my_role()) = 'admin') with check ((select private.my_role()) = 'admin');
create policy versions_admin_delete on public.data_versions for delete to authenticated
  using ((select private.my_role()) = 'admin');

-- 로그인 링크 요청 기록에 기본 키
alter table public.auth_link_requests add column id bigint generated always as identity primary key;
