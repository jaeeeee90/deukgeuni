-- 득근이 12차: 운동방·운동 종목·개별 세트 영구 삭제
-- 전제: 001~011_create_room_ai_friend.sql을 Supabase에 이미 적용했습니다.
-- 기존 migration은 수정하지 않고, 이 파일만 Supabase SQL Editor에서 1회 실행합니다.
-- 모든 함수 호출은 하나의 DB 트랜잭션으로 처리됩니다.

create or replace function public.delete_room_permanently(p_room_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  current_user_id uuid := (select auth.uid());
  target_room public.rooms;
begin
  if current_user_id is null then
    raise exception 'not_authenticated';
  end if;

  select room.* into target_room
  from public.rooms as room
  where room.id = p_room_id
  for update;

  if target_room.id is null then
    raise exception 'room_not_found';
  end if;

  if target_room.creator_id <> current_user_id
    or not exists (
      select 1
      from public.room_members as member
      where member.room_id = p_room_id
        and member.user_id = current_user_id
        and member.role = 'owner'
        and member.status = 'active'
    ) then
    raise exception 'room_delete_not_allowed';
  end if;

  -- room_ai_friends, room_ai_events, room_messages, 운동 기록,
  -- 회원·참여·초대 데이터는 rooms FK CASCADE로 같은 트랜잭션에서 제거됩니다.
  delete from public.rooms where id = p_room_id;
end;
$$;

revoke all on function public.delete_room_permanently(uuid) from public, anon, authenticated;
grant execute on function public.delete_room_permanently(uuid) to authenticated;

create or replace function public.delete_workout_entry(p_entry_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  current_user_id uuid := (select auth.uid());
  target_room_id uuid;
begin
  if current_user_id is null then
    raise exception 'not_authenticated';
  end if;

  select entry.room_id into target_room_id
  from public.workout_entries as entry
  join public.rooms as room on room.id = entry.room_id and room.deleted_at is null
  where entry.id = p_entry_id
  for update;

  if target_room_id is null then
    raise exception 'workout_entry_not_found';
  end if;

  if not exists (
    select 1
    from public.room_members as member
    where member.room_id = target_room_id
      and member.user_id = current_user_id
      and member.status = 'active'
  ) then
    raise exception 'workout_entry_delete_not_allowed';
  end if;

  -- entry_id FK CASCADE가 처리하지만 source_id는 FK가 아니므로 명시적으로 제거합니다.
  delete from public.room_ai_events
  where room_id = target_room_id
    and (
      entry_id = p_entry_id
      or (kind = 'set' and source_id in (
        select workout_set.id
        from public.workout_sets as workout_set
        where workout_set.entry_id = p_entry_id
      ))
    );

  delete from public.workout_entries where id = p_entry_id;
end;
$$;

revoke all on function public.delete_workout_entry(uuid) from public, anon, authenticated;
grant execute on function public.delete_workout_entry(uuid) to authenticated;

create or replace function public.delete_workout_set(p_set_id uuid)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  current_user_id uuid := (select auth.uid());
  target_room_id uuid;
begin
  if current_user_id is null then
    raise exception 'not_authenticated';
  end if;

  select entry.room_id into target_room_id
  from public.workout_sets as workout_set
  join public.workout_entries as entry on entry.id = workout_set.entry_id
  join public.rooms as room on room.id = entry.room_id and room.deleted_at is null
  where workout_set.id = p_set_id
    and workout_set.user_id = current_user_id
  for update;

  if target_room_id is null then
    raise exception 'workout_set_not_found';
  end if;

  if not exists (
    select 1
    from public.room_members as member
    where member.room_id = target_room_id
      and member.user_id = current_user_id
      and member.status = 'active'
  ) then
    raise exception 'workout_set_delete_not_allowed';
  end if;

  -- room_ai_events.source_id는 원본 세트를 참조하는 FK가 아닙니다.
  -- finish_room_ai_event가 동시에 실행 중이어도 이 삭제 트랜잭션 이후 원본을 찾지 못해 publish하지 못합니다.
  delete from public.room_ai_events
  where room_id = target_room_id
    and kind = 'set'
    and source_id = p_set_id;

  delete from public.workout_sets
  where id = p_set_id and user_id = current_user_id;
end;
$$;

revoke all on function public.delete_workout_set(uuid) from public, anon, authenticated;
grant execute on function public.delete_workout_set(uuid) to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'rooms'
  ) then
    alter publication supabase_realtime add table public.rooms;
  end if;
end
$$;
