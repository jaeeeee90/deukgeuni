-- 득근이 12차 영구 삭제 migration 검증 SQL
-- 읽기 전용입니다. 실제 데이터를 삭제하거나 변경하지 않습니다.

-- 1) migration 011 AI 친구 테이블과 migration 012 삭제 RPC 존재 확인
select 'table' as object_type, table_name as object_name
from information_schema.tables
where table_schema = 'public'
  and table_name in ('room_ai_friends', 'room_ai_events')
union all
select 'routine', routine_name
from information_schema.routines
where routine_schema = 'public'
  and routine_name in ('delete_room_permanently', 'delete_workout_entry', 'delete_workout_set')
order by object_type, object_name;

-- 2) 삭제 RPC는 authenticated에게만 실행 권한이 있어야 합니다.
select routine_name, grantee, privilege_type
from information_schema.routine_privileges
where routine_schema = 'public'
  and routine_name in ('delete_room_permanently', 'delete_workout_entry', 'delete_workout_set')
order by routine_name, grantee, privilege_type;

select
  has_function_privilege('authenticated', 'public.delete_room_permanently(uuid)', 'EXECUTE') as authenticated_can_delete_room,
  has_function_privilege('authenticated', 'public.delete_workout_entry(uuid)', 'EXECUTE') as authenticated_can_delete_entry,
  has_function_privilege('authenticated', 'public.delete_workout_set(uuid)', 'EXECUTE') as authenticated_can_delete_set,
  has_function_privilege('anon', 'public.delete_room_permanently(uuid)', 'EXECUTE') as anon_can_delete_room,
  has_function_privilege('anon', 'public.delete_workout_entry(uuid)', 'EXECUTE') as anon_can_delete_entry,
  has_function_privilege('anon', 'public.delete_workout_set(uuid)', 'EXECUTE') as anon_can_delete_set;

-- 3) 방 삭제 대상 FK가 CASCADE인지 확인
select
  tc.table_name,
  tc.constraint_name,
  rc.delete_rule
from information_schema.table_constraints tc
join information_schema.referential_constraints rc
  on rc.constraint_schema = tc.constraint_schema
 and rc.constraint_name = tc.constraint_name
where tc.constraint_schema = 'public'
  and tc.constraint_type = 'FOREIGN KEY'
  and tc.table_name in (
    'room_members', 'workout_entries', 'workout_attendance',
    'room_messages', 'room_invitations', 'room_friend_invitations',
    'room_ai_friends', 'room_ai_events'
  )
order by tc.table_name, tc.constraint_name;

-- 4) AI 가상 기록의 고아 행 확인. 결과가 0건이어야 합니다.
select e.kind, e.source_id, e.room_id, e.entry_id
from public.room_ai_events e
left join public.rooms r on r.id = e.room_id
left join public.workout_entries we on we.id = e.entry_id
where r.id is null
   or (e.kind = 'set' and (we.id is null or we.room_id <> e.room_id));

-- 5) 특정 방 삭제 전후 확인
-- <room_uuid>를 삭제 전에 기록한 테스트 방 UUID로 바꿔 실행합니다.
select 'room_members' as table_name, count(*) as remaining
from public.room_members where room_id = '<room_uuid>'::uuid
union all
select 'workout_entries', count(*)
from public.workout_entries where room_id = '<room_uuid>'::uuid
union all
select 'workout_sets', count(*)
from public.workout_sets s
join public.workout_entries e on e.id = s.entry_id
where e.room_id = '<room_uuid>'::uuid
union all
select 'workout_attendance', count(*)
from public.workout_attendance where room_id = '<room_uuid>'::uuid
union all
select 'room_messages', count(*)
from public.room_messages where room_id = '<room_uuid>'::uuid
union all
select 'room_ai_friends', count(*)
from public.room_ai_friends where room_id = '<room_uuid>'::uuid
union all
select 'room_ai_events', count(*)
from public.room_ai_events where room_id = '<room_uuid>'::uuid;

-- 6) 운동 종목·날짜별 AI 이벤트 확인
-- 삭제 전 대상 entry UUID를 기록하고, 삭제 후 아래 결과가 0인지 확인합니다.
-- select count(*) as remaining_ai_events
-- from public.room_ai_events
-- where entry_id = '<entry_uuid>'::uuid
--    or (kind = 'set' and source_id in (
--      select id from public.workout_sets where entry_id = '<entry_uuid>'::uuid
--    ));

-- 7) 개별 세트 삭제 후 source_id 기반 AI 이벤트 확인
-- 삭제 전 set UUID를 기록하고, 삭제 후 결과가 0인지 확인합니다.
-- select count(*) as remaining_ai_event_for_set
-- from public.room_ai_events
-- where kind = 'set' and source_id = '<set_uuid>'::uuid;

-- 8) 다른 방·다른 날짜 기록 보존 확인
-- 삭제 전후 두 결과가 동일해야 합니다.
-- select count(*) from public.workout_entries where room_id = '<other_room_uuid>'::uuid;
-- select count(*) from public.workout_entries
-- where room_id = '<same_room_uuid>'::uuid
--   and workout_date <> '<deleted_date>'::date;

-- 9) 통계 원천 데이터는 남은 entry와 set만 반환되어야 합니다.
select e.room_id, e.workout_date, e.exercise_id, count(s.id) as valid_set_count
from public.workout_entries e
left join public.workout_sets s on s.entry_id = e.id
where e.room_id = '<remaining_room_uuid>'::uuid
 group by e.room_id, e.workout_date, e.exercise_id
order by e.workout_date, e.exercise_id;
