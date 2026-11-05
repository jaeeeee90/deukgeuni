-- 득근이 후속 수정: 신규 프로필 생성 함수의 PostgreSQL trim 호출 수정
-- 전제: 006_create_friendships.sql이 이미 운영 DB에 적용되어 있습니다.
-- 이 migration은 운영 DB의 기존 함수 정의만 교체하며, 기존 migration을 수정·재실행하지 않습니다.
-- 기존 트리거, RLS 정책, 사용자, 운동방, 운동 기록은 변경하지 않습니다.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private, extensions
as $$
declare
  attempt integer;
  violated_constraint text;
begin
  for attempt in 1..10 loop
    begin
      insert into public.profiles (id, display_name, friend_code)
      values (
        new.id,
        coalesce(nullif(pg_catalog.btrim(new.raw_user_meta_data ->> 'display_name'), ''), '득근이 사용자'),
        private.generate_friend_code()
      );
      return new;
    exception
      when unique_violation then
        get stacked diagnostics violated_constraint = constraint_name;
        if violated_constraint <> 'profiles_friend_code_key' then
          raise exception 'profile_creation_failed';
        end if;
        if attempt = 10 then
          raise exception 'friend_code_generation_failed';
        end if;
    end;
  end loop;

  raise exception 'profile_creation_failed';
exception
  when others then
    if sqlstate = 'P0001' then
      raise;
    end if;
    raise exception 'profile_creation_failed';
end;
$$;

-- CREATE OR REPLACE FUNCTION은 기존 함수 소유자와 권한(ACL)을 유지합니다.
-- 기존 on_auth_user_created 트리거도 같은 함수 시그니처를 계속 참조합니다.
