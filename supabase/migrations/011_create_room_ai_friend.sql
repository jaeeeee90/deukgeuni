-- Additive: existing member/record/chat policies are untouched.
begin;
create table public.room_ai_friends (
  room_id uuid primary key references public.rooms(id) on delete cascade,
  enabled_since timestamptz
);
create table public.room_ai_events (
  kind text not null check (kind in ('chat', 'set')),
  source_id uuid not null,
  room_id uuid not null references public.rooms(id) on delete cascade,
  actor_id uuid not null references public.profiles(id) on delete cascade,
  enabled_since timestamptz not null,
  entry_id uuid references public.workout_entries(id) on delete cascade,
  workout_date date,
  recording_method text,
  virtual_set jsonb,
  message_id uuid references public.room_messages(id) on delete set null,
  claimed_at timestamptz not null default clock_timestamp(),
  primary key (kind, source_id),
  check (virtual_set is null or (kind = 'set' and entry_id is not null and jsonb_typeof(virtual_set) = 'object'))
);
create index room_ai_events_room_date_idx on public.room_ai_events (room_id, workout_date, claimed_at);
create index room_ai_events_room_claim_idx on public.room_ai_events (room_id, claimed_at desc);

alter table public.room_ai_friends enable row level security;
alter table public.room_ai_events enable row level security;
revoke all on public.room_ai_friends, public.room_ai_events from public, anon, authenticated;
grant select on public.room_ai_friends to authenticated;
grant select (kind, source_id, room_id, entry_id, workout_date, recording_method, virtual_set, claimed_at) on public.room_ai_events to authenticated;
create policy room_ai_friends_member_read on public.room_ai_friends for select to authenticated
  using ((select private.is_active_chat_room_member(room_id)));
create policy room_ai_events_member_read on public.room_ai_events for select to authenticated
  using (virtual_set is not null and (select private.is_active_chat_room_member(room_id)));

create function public.set_room_ai_friend(p_room_id uuid, p_enabled boolean)
returns boolean language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if p_enabled is null or not private.is_active_chat_room_member(p_room_id)
     or not exists (select 1 from public.rooms where id = p_room_id and creator_id = auth.uid()) then
    raise exception 'room_ai_owner_required' using errcode = '42501';
  end if;
  insert into public.room_ai_friends as f (room_id, enabled_since)
    values (p_room_id, case when p_enabled then clock_timestamp() end)
    on conflict (room_id) do update set enabled_since =
      case when p_enabled then coalesce(f.enabled_since, excluded.enabled_since) end;
  return p_enabled;
end;
$$;

-- Only the Edge Function can claim an event. The supplied actor is obtained by server-side JWT verification.
create function public.claim_room_ai_event(p_room_id uuid, p_kind text, p_source_id uuid, p_actor_id uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  joined_at timestamptz;
  source_time timestamptz;
  entry public.workout_entries%rowtype;
  human_set public.workout_sets%rowtype;
  chat_context jsonb;
  trigger_text text;
  set_context jsonb;
  inserted_id uuid;
begin
  if not exists (select 1 from public.room_members m join public.rooms r on r.id = m.room_id
     where r.id = p_room_id and r.deleted_at is null and m.user_id = p_actor_id and m.status = 'active') then
    return jsonb_build_object('status', 'not_allowed');
  end if;
  select enabled_since into joined_at from public.room_ai_friends where room_id = p_room_id for update;
  if joined_at is null then return jsonb_build_object('status', 'not_enabled'); end if;

  if p_kind = 'chat' then
    select created_at, left(content, 400) into source_time, trigger_text from public.room_messages
      where id = p_source_id and room_id = p_room_id and sender_type = 'user' and sender_user_id = p_actor_id;
  elsif p_kind = 'set' then
    select s.* into human_set from public.workout_sets s join public.workout_entries e on e.id = s.entry_id
      where s.id = p_source_id and s.user_id = p_actor_id and e.room_id = p_room_id;
    source_time := human_set.created_at;
    select * into entry from public.workout_entries where id = human_set.entry_id and room_id = p_room_id;
    if entry.id is null then return jsonb_build_object('status', 'not_allowed'); end if;
    set_context := jsonb_strip_nulls(jsonb_build_object('exercise', entry.exercise_name, 'recording_method', human_set.recording_method,
      'weight', human_set.weight, 'reps', human_set.reps, 'duration_seconds', human_set.duration_seconds,
      'duration_minutes', human_set.duration_minutes, 'distance_km', human_set.distance_km));
  end if;
  if source_time is null then return jsonb_build_object('status', 'not_allowed'); end if;
  if source_time < joined_at or source_time < clock_timestamp() - interval '5 minutes' then
    return jsonb_build_object('status', 'stale');
  end if;
  if exists (select 1 from public.room_ai_events where kind = p_kind and source_id = p_source_id) then
    return jsonb_build_object('status', 'duplicate');
  end if;
  if (select count(*) from public.room_ai_events where room_id = p_room_id and claimed_at > clock_timestamp() - interval '1 minute') >= 12 then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  insert into public.room_ai_events (kind, source_id, room_id, actor_id, enabled_since, entry_id, workout_date, recording_method)
    values (p_kind, p_source_id, p_room_id, p_actor_id, joined_at, entry.id, entry.workout_date, human_set.recording_method)
    on conflict (kind, source_id) do nothing returning source_id into inserted_id;
  if inserted_id is null then return jsonb_build_object('status', 'duplicate'); end if;

  select coalesce(jsonb_agg(jsonb_build_object('sender', x.sender_type, 'text', x.snippet) order by x.created_at, x.id), '[]'::jsonb)
    into chat_context from (select id, sender_type, left(content, 300) as snippet, created_at
      from public.room_messages where room_id = p_room_id and sender_type in ('user', 'ai')
        and created_at <= source_time and (p_kind <> 'chat' or id <> p_source_id)
      order by created_at desc, id desc limit 6) x;
  return jsonb_build_object('status', 'claimed', 'context', jsonb_strip_nulls(jsonb_build_object(
    'event', p_kind, 'message', trigger_text, 'chat', chat_context, 'set', set_context,
    'latest_exercise', (select e.exercise_name from public.workout_entries e join public.workout_sets s on s.entry_id = e.id
      where e.room_id = p_room_id and s.created_at <= source_time order by s.created_at desc, s.id desc limit 1))));
end;
$$;

-- Publish both artifacts in one transaction. A removed/reinvited AI can't publish a stale claim.
create function public.finish_room_ai_event(p_room_id uuid, p_kind text, p_source_id uuid, p_actor_id uuid, p_message text, p_set jsonb)
returns boolean language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  job public.room_ai_events%rowtype;
  joined_at timestamptz;
  inserted_id uuid;
begin
  select enabled_since into joined_at from public.room_ai_friends where room_id = p_room_id for share;
  if joined_at is null or not exists (select 1 from public.room_members m join public.rooms r on r.id = m.room_id
    where r.id = p_room_id and r.deleted_at is null and m.user_id = p_actor_id and m.status = 'active') then return false; end if;
  select * into job from public.room_ai_events where kind = p_kind and source_id = p_source_id
    and room_id = p_room_id and actor_id = p_actor_id for update;
  if job.source_id is null or job.enabled_since <> joined_at or job.message_id is not null
    or job.claimed_at < clock_timestamp() - interval '2 minutes'
    or coalesce(char_length(btrim(p_message)), 0) not between 1 and 240 then return false; end if;
  if p_kind = 'set' and (p_set is null or jsonb_typeof(p_set) <> 'object' or not exists (
      select 1 from public.workout_sets where id = p_source_id and user_id = p_actor_id and entry_id = job.entry_id)) then return false; end if;
  if p_kind = 'chat' and p_set is not null then return false; end if;
  insert into public.room_messages (room_id, sender_type, sender_agent_id, content)
    values (p_room_id, 'ai', 'ai-deukgeuni', btrim(p_message)) returning id into inserted_id;
  update public.room_ai_events set message_id = inserted_id, virtual_set = p_set
    where kind = p_kind and source_id = p_source_id;
  return true;
end;
$$;

revoke all on function public.set_room_ai_friend(uuid, boolean) from public, anon, authenticated;
grant execute on function public.set_room_ai_friend(uuid, boolean) to authenticated;
revoke all on function public.claim_room_ai_event(uuid, text, uuid, uuid), public.finish_room_ai_event(uuid, text, uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.claim_room_ai_event(uuid, text, uuid, uuid), public.finish_room_ai_event(uuid, text, uuid, uuid, text, jsonb) to service_role;
alter publication supabase_realtime add table public.room_ai_friends, public.room_ai_events;
commit;
