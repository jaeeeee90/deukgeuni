-- Additive claim leases and per-actor limits; existing room/AI rows are preserved.
begin;
alter table public.room_ai_events add column claim_token uuid;

create table public.room_ai_account_usage (
  actor_id uuid not null references public.profiles(id) on delete cascade,
  window_kind text not null check (window_kind in ('minute', 'day')),
  window_start timestamptz not null,
  attempts integer not null check (attempts > 0),
  primary key (actor_id, window_kind, window_start)
);
alter table public.room_ai_account_usage enable row level security;
revoke all on public.room_ai_account_usage from public, anon, authenticated;
-- No client access to counters. Keep historical counters for abuse auditing; remove old buckets via maintenance.

create or replace function public.claim_room_ai_event(p_room_id uuid, p_kind text, p_source_id uuid, p_actor_id uuid)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  joined_at timestamptz;
  source_time timestamptz;
  entry public.workout_entries%rowtype;
  human_set public.workout_sets%rowtype;
  prior public.room_ai_events%rowtype;
  chat_context jsonb;
  trigger_text text;
  set_context jsonb;
  lease uuid := gen_random_uuid();
  minute_start timestamptz := date_trunc('minute', clock_timestamp());
  day_start timestamptz := date_trunc('day', clock_timestamp());
begin
  if not exists (select 1 from public.room_members m join public.rooms r on r.id = m.room_id
     where r.id = p_room_id and r.deleted_at is null and m.user_id = p_actor_id and m.status = 'active') then
    return jsonb_build_object('status', 'not_allowed');
  end if;
  -- Serializes claims within a room, including same-event competitors.
  select enabled_since into joined_at from public.room_ai_friends where room_id = p_room_id for update;
  if joined_at is null then return jsonb_build_object('status', 'not_enabled'); end if;

  if p_kind = 'chat' then
    select created_at, left(content, 400) into source_time, trigger_text from public.room_messages
      where id = p_source_id and room_id = p_room_id and sender_type = 'user' and sender_user_id = p_actor_id
      for key share;
  elsif p_kind = 'set' then
    select s.* into human_set from public.workout_sets s join public.workout_entries e on e.id = s.entry_id
      where s.id = p_source_id and s.user_id = p_actor_id and e.room_id = p_room_id for key share of s;
    source_time := human_set.created_at;
    select * into entry from public.workout_entries where id = human_set.entry_id and room_id = p_room_id;
    if entry.id is null then return jsonb_build_object('status', 'not_allowed'); end if;
    set_context := jsonb_strip_nulls(jsonb_build_object('exercise', entry.exercise_name, 'recording_method', human_set.recording_method,
      'weight', human_set.weight, 'reps', human_set.reps, 'duration_seconds', human_set.duration_seconds,
      'duration_minutes', human_set.duration_minutes, 'distance_km', human_set.distance_km));
  end if;
  if source_time is null then return jsonb_build_object('status', 'not_allowed'); end if;
  if source_time < joined_at then return jsonb_build_object('status', 'stale'); end if;

  select * into prior from public.room_ai_events where kind = p_kind and source_id = p_source_id for update;
  if prior.source_id is not null then
    if prior.room_id <> p_room_id or prior.actor_id <> p_actor_id or prior.enabled_since <> joined_at then
      return jsonb_build_object('status', 'not_allowed');
    end if;
    if prior.message_id is not null then return jsonb_build_object('status', 'duplicate'); end if;
    if prior.claimed_at > clock_timestamp() - interval '2 minutes' then
      return jsonb_build_object('status', 'in_progress');
    end if;
    -- Do not keep retrying abandoned jobs forever.
    if source_time < clock_timestamp() - interval '1 day' then return jsonb_build_object('status', 'stale'); end if;
  elsif source_time < clock_timestamp() - interval '5 minutes' then
    return jsonb_build_object('status', 'stale');
  end if;

  -- Different rooms can claim simultaneously; the actor advisory lock serializes account quotas.
  perform pg_advisory_xact_lock(hashtextextended(p_actor_id::text, 0));
  if (select count(*) from public.room_ai_events where room_id = p_room_id and claimed_at > clock_timestamp() - interval '1 minute') >= 12
    or (select attempts from public.room_ai_account_usage where actor_id = p_actor_id and window_kind = 'minute' and window_start = minute_start) >= 12
    or (select attempts from public.room_ai_account_usage where actor_id = p_actor_id and window_kind = 'day' and window_start = day_start) >= 200 then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  insert into public.room_ai_account_usage (actor_id, window_kind, window_start, attempts)
    values (p_actor_id, 'minute', minute_start, 1), (p_actor_id, 'day', day_start, 1)
    on conflict (actor_id, window_kind, window_start) do update set attempts = public.room_ai_account_usage.attempts + 1;
  if prior.source_id is not null then
    update public.room_ai_events set claim_token = lease, claimed_at = clock_timestamp()
      where kind = p_kind and source_id = p_source_id;
  else
    insert into public.room_ai_events (kind, source_id, room_id, actor_id, enabled_since, entry_id, workout_date, recording_method, claim_token)
      values (p_kind, p_source_id, p_room_id, p_actor_id, joined_at, entry.id, entry.workout_date, human_set.recording_method, lease);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('sender', x.sender_type, 'text', x.snippet) order by x.created_at, x.id), '[]'::jsonb)
    into chat_context from (select id, sender_type, left(content, 300) as snippet, created_at
      from public.room_messages where room_id = p_room_id and sender_type in ('user', 'ai')
        and created_at <= source_time and (p_kind <> 'chat' or id <> p_source_id)
      order by created_at desc, id desc limit 6) x;
  return jsonb_build_object('status', 'claimed', 'claim_token', lease, 'context', jsonb_strip_nulls(jsonb_build_object(
    'event', p_kind, 'message', trigger_text, 'chat', chat_context, 'set', set_context,
    'latest_exercise', (select e.exercise_name from public.workout_entries e join public.workout_sets s on s.entry_id = e.id
      where e.room_id = p_room_id and s.created_at <= source_time order by s.created_at desc, s.id desc limit 1))));
end;
$$;

-- Remove the old tokenless signature so it cannot publish a superseded lease.
drop function public.finish_room_ai_event(uuid, text, uuid, uuid, text, jsonb);
create function public.finish_room_ai_event(p_room_id uuid, p_kind text, p_source_id uuid, p_actor_id uuid,
  p_message text, p_set jsonb, p_claim_token uuid)
returns boolean language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  job public.room_ai_events%rowtype;
  joined_at timestamptz;
  inserted_id uuid;
begin
  select enabled_since into joined_at from public.room_ai_friends where room_id = p_room_id for share;
  if joined_at is null or not exists (select 1 from public.room_members m join public.rooms r on r.id = m.room_id
    where r.id = p_room_id and r.deleted_at is null and m.user_id = p_actor_id and m.status = 'active') then return false; end if;
  -- Source lock before job lock matches delete RPC lock order and excludes concurrent deletion.
  if p_kind = 'chat' then
    perform 1 from public.room_messages where id = p_source_id and room_id = p_room_id
      and sender_type = 'user' and sender_user_id = p_actor_id for key share;
  elsif p_kind = 'set' then
    perform 1 from public.workout_sets s join public.workout_entries e on e.id = s.entry_id
      where s.id = p_source_id and s.user_id = p_actor_id and e.room_id = p_room_id for key share of s;
  else
    return false;
  end if;
  if not found then return false; end if;
  select * into job from public.room_ai_events where kind = p_kind and source_id = p_source_id
    and room_id = p_room_id and actor_id = p_actor_id for update;
  if job.source_id is null or job.enabled_since <> joined_at or job.message_id is not null
    or job.claim_token is distinct from p_claim_token or p_claim_token is null
    or job.claimed_at < clock_timestamp() - interval '2 minutes'
    or coalesce(char_length(btrim(p_message)), 0) not between 1 and 240 then return false; end if;
  if p_kind = 'set' and (p_set is null or jsonb_typeof(p_set) <> 'object' or not exists (
      select 1 from public.workout_sets where id = p_source_id and user_id = p_actor_id and entry_id = job.entry_id)) then return false; end if;
  if p_kind = 'chat' and (p_set is not null or not exists (
      select 1 from public.room_messages where id = p_source_id and room_id = p_room_id
        and sender_type = 'user' and sender_user_id = p_actor_id)) then return false; end if;
  insert into public.room_messages (room_id, sender_type, sender_agent_id, content)
    values (p_room_id, 'ai', 'ai-deukgeuni', btrim(p_message)) returning id into inserted_id;
  update public.room_ai_events set message_id = inserted_id, virtual_set = p_set
    where kind = p_kind and source_id = p_source_id;
  return true;
end;
$$;
revoke all on function public.finish_room_ai_event(uuid, text, uuid, uuid, text, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.finish_room_ai_event(uuid, text, uuid, uuid, text, jsonb, uuid) to service_role;
-- A failed provider/validation call can release only its own lease for an immediate retry.
create function public.release_room_ai_event(p_room_id uuid, p_kind text, p_source_id uuid,
  p_actor_id uuid, p_claim_token uuid)
returns boolean language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  if p_claim_token is null then return false; end if;
  update public.room_ai_events
    set claim_token = null, claimed_at = clock_timestamp() - interval '3 minutes'
    where room_id = p_room_id and kind = p_kind and source_id = p_source_id
      and actor_id = p_actor_id and claim_token = p_claim_token and message_id is null;
  return found;
end;
$$;
revoke all on function public.release_room_ai_event(uuid, text, uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.release_room_ai_event(uuid, text, uuid, uuid, uuid) to service_role;
commit;
