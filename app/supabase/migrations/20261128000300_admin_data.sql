-- 데이터 교체(FR-021): 비공개 저장소 두 개와 활성 버전 전환 함수
-- 파일은 사용자가 직접 읽지 않는다. 서버가 서버 전용 키로 5분짜리 서명 URL을 만들어 준다(§4.5)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('analysis', 'analysis', false, 10485760, array['application/json']),
       ('analysis-tmp', 'analysis-tmp', false, 10485760, array['application/json'])
on conflict (id) do nothing;

-- 활성 버전 바꾸기·되돌리기: 기존 해제와 새 지정을 한 트랜잭션에서. 앞 버전 id를 돌려준다
create function public.activate_data_version(vid uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  prev uuid;
  st text;
begin
  if private.my_role() is distinct from 'admin' then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select status into st from public.data_versions where id = vid for update;
  if st is null then raise exception 'not found' using errcode = 'PT404'; end if;
  if st <> 'validated' then raise exception 'not validated' using errcode = 'PT409'; end if;
  select id into prev from public.data_versions where is_active for update;
  if prev = vid then return prev; end if;
  update public.data_versions set is_active = false where is_active;
  update public.data_versions set is_active = true, activated_at = now() where id = vid;
  return prev;
end $$;
revoke execute on function public.activate_data_version(uuid) from public, anon;
grant execute on function public.activate_data_version(uuid) to authenticated;
