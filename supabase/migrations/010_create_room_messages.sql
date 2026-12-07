-- 득근이 3-3차: 운동방 실시간 채팅
-- 기존 테이블·데이터·RLS는 변경하지 않습니다.
-- Supabase SQL Editor에서 사용자가 직접 실행합니다.

create table if not exists public.room_messages (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  sender_type text not null default 'user',
  sender_user_id uuid references public.profiles(id) on delete cascade,
  sender_agent_id text,
  content text not null,
  created_at timestamptz not null default timezone('utc', now()),
  constraint room_messages_sender_type_allowed check (sender_type in ('user', 'ai', 'system')),
  constraint room_messages_content_length check (char_length(btrim(content)) between 1 and 2000),
  constraint room_messages_sender_identity check (
    (sender_type = 'user' and sender_user_id is not null and sender_agent_id is null)
    or (sender_type = 'ai' and sender_user_id is null and sender_agent_id is not null)
    or (sender_type = 'system' and sender_user_id is null and sender_agent_id is null)
  )
);

create index if not exists room_messages_room_created_at_key
on public.room_messages (room_id, created_at desc, id desc);

alter table public.room_messages enable row level security;
revoke all on table public.room_messages from anon, authenticated;
grant select on table public.room_messages to authenticated;
grant insert (room_id, sender_type, sender_user_id, content) on table public.room_messages to authenticated;

create or replace function private.is_active_chat_room_member(target_room_id uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $$
  select exists (
    select 1
    from public.rooms room
    join public.room_members member on member.room_id = room.id
    where room.id = target_room_id
      and room.deleted_at is null
      and member.user_id = (select auth.uid())
      and member.status = 'active'
  );
$$;

revoke all on function private.is_active_chat_room_member(uuid) from public, anon, authenticated;
grant execute on function private.is_active_chat_room_member(uuid) to authenticated;

drop policy if exists "room_messages_select_active_member" on public.room_messages;
create policy "room_messages_select_active_member"
on public.room_messages
for select
to authenticated
using ((select private.is_active_chat_room_member(room_id)));

drop policy if exists "room_messages_insert_own_user" on public.room_messages;
create policy "room_messages_insert_own_user"
on public.room_messages
for insert
to authenticated
with check (
  sender_type = 'user'
  and sender_user_id = (select auth.uid())
  and (select private.is_active_chat_room_member(room_id))
);

-- AI·시스템 메시지는 일반 클라이언트 INSERT 권한을 부여하지 않습니다.
-- 향후 전용 Edge Function/RPC에서만 별도 권한으로 작성합니다.

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'room_messages'
  ) then
    alter publication supabase_realtime add table public.room_messages;
  end if;
end
$$;
