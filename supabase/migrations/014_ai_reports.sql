-- Additive AI reports. Apply after 001-012; never send workout rows directly from the client.
begin;

create table public.ai_reports (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null references public.profiles(id) on delete cascade,
  scope text not null check (scope in ('personal', 'group')),
  room_id uuid references public.rooms(id) on delete cascade,
  scope_key text not null,
  start_date date,
  start_key text not null,
  end_date date not null,
  fingerprint text not null,
  status text not null check (status in ('generating', 'ready', 'failed')),
  claim_token uuid not null default gen_random_uuid(),
  claimed_at timestamptz not null default clock_timestamp(),
  good_points text,
  weak_points text,
  check (scope = 'personal' or room_id is not null),
  check (start_date is null or start_date <= end_date),
  check (status <> 'ready' or (good_points is not null and weak_points is not null)),
  unique (actor_id, scope, scope_key, start_key, end_date, fingerprint)
);
create index ai_reports_actor_recent_idx on public.ai_reports(actor_id, claimed_at desc);

create table public.ai_report_attempts (
  actor_id uuid not null references public.profiles(id) on delete cascade,
  attempted_at timestamptz not null default clock_timestamp()
);
create index ai_report_attempts_actor_time_idx on public.ai_report_attempts(actor_id, attempted_at desc);

alter table public.ai_reports enable row level security;
alter table public.ai_report_attempts enable row level security;
revoke all on public.ai_reports, public.ai_report_attempts from public, anon, authenticated;
-- Only verified-user Edge Function calls, made with service_role, can reach these RPCs.

create function private.ai_report_snapshot(p_actor_id uuid, p_scope text, p_room_id uuid,
  p_start_date date, p_end_date date)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare result jsonb;
begin
  if p_actor_id is null or p_scope not in ('personal', 'group') or p_scope is null
     or p_end_date is null
     or p_start_date > p_end_date
     or (p_scope = 'group' and p_room_id is null) then
    return null;
  end if;
  if p_room_id is not null and not exists (
    select 1 from public.rooms r join public.room_members m on m.room_id = r.id
    where r.id = p_room_id and r.deleted_at is null and m.user_id = p_actor_id and m.status = 'active'
  ) then return null; end if;
  -- Personal all-rooms sees only rooms where the requester is currently active.
  -- Group sees only sets owned by currently active members of this one room.
  with active_rooms as materialized (
    select r.id from public.rooms r join public.room_members m on m.room_id = r.id
    where m.user_id = p_actor_id and m.status = 'active' and r.deleted_at is null
      and (p_room_id is null or r.id = p_room_id)
  ), members as materialized (
    select m.user_id from public.room_members m
    where m.room_id = p_room_id and m.status = 'active' and p_scope = 'group'
  ), scoped as materialized (
    select s.id, s.user_id, e.room_id, e.workout_date, e.exercise_id, e.exercise_name,
      e.recording_method as entry_method, s.recording_method, s.set_order, s.recorded_order,
      s.weight, s.reps, s.duration_seconds, s.duration_minutes, s.distance_km
    from public.workout_sets s join public.workout_entries e on e.id = s.entry_id
    join active_rooms ar on ar.id = e.room_id
    where (p_start_date is null or e.workout_date >= p_start_date)
      and e.workout_date <= p_end_date
      and (p_scope = 'group' or s.user_id = p_actor_id)
      and (p_scope <> 'group' or exists (select 1 from members m where m.user_id = s.user_id))
  ), daily as (
    select workout_date, count(distinct user_id) as people from scoped group by workout_date
  ), exercises as (
    select exercise_id, exercise_name, count(*) as sets, count(distinct workout_date) as days
    from scoped group by exercise_id, exercise_name
  ), per_member as (
    select user_id, count(*) as sets, count(distinct workout_date) as days
    from scoped group by user_id
  ), periods as (
    select case when p_start_date is not null and workout_date < p_start_date + ((p_end_date - p_start_date + 1) / 2)
      then 'first' else 'last' end as half, workout_date, exercise_id from scoped
  )
  select jsonb_build_object(
    'fingerprint', md5(jsonb_build_object(
      'rooms', (select coalesce(jsonb_agg(id order by id), '[]'::jsonb) from active_rooms),
      'members', (select coalesce(jsonb_agg(user_id order by user_id), '[]'::jsonb) from members),
      'sets', (select coalesce(jsonb_agg(to_jsonb(scoped) order by id), '[]'::jsonb) from scoped)
    )::text),
    'facts', jsonb_build_object(
      'scope', p_scope, 'startDate', p_start_date, 'endDate', p_end_date,
      'workoutDays', (select count(*) from daily),
      'setCount', (select count(*) from scoped),
      'exerciseCount', (select count(*) from exercises),
      'memberCount', (select count(*) from members),
      'togetherDays', (select count(*) from daily where people > 1),
      'exercises', (select coalesce(jsonb_agg(jsonb_build_object('name', exercise_name, 'setCount', sets, 'days', days)
        order by sets desc, exercise_id, exercise_name), '[]'::jsonb) from (
          select * from exercises order by sets desc, exercise_id, exercise_name limit 30
        ) top_exercises),
      'members', (select coalesce(jsonb_agg(jsonb_build_object('setCount', sets, 'workoutDays', days)
        order by sets desc, user_id), '[]'::jsonb) from (select * from per_member order by sets desc, user_id limit 30) top_members),
      'periods', (select coalesce(jsonb_agg(jsonb_build_object('half', half, 'setCount', sets, 'workoutDays', days,
        'exerciseCount', exercise_count) order by half), '[]'::jsonb) from (
          select half, count(*) as sets, count(distinct workout_date) as days,
            count(distinct exercise_id) as exercise_count
          from periods group by half
        ) p)
    )
  ) into result;
  return result;
end;
$$;
revoke all on function private.ai_report_snapshot(uuid,text,uuid,date,date) from public, anon, authenticated;

create function public.claim_ai_report(p_actor_id uuid, p_scope text, p_room_id uuid,
  p_start_date date, p_end_date date)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare snap jsonb; job public.ai_reports%rowtype; now_at timestamptz := clock_timestamp();
  key_room text := coalesce(p_room_id::text, 'all'); key_start text := coalesce(p_start_date::text, 'all');
begin
  if p_actor_id is null then return jsonb_build_object('status','not_allowed'); end if;
  -- Per-account serialization makes deduplication and rate checks atomic across requests.
  perform pg_advisory_xact_lock(hashtextextended(p_actor_id::text, 2026));
  snap := private.ai_report_snapshot(p_actor_id, p_scope, p_room_id, p_start_date, p_end_date);
  if snap is null then return jsonb_build_object('status','not_allowed'); end if;
  select * into job from public.ai_reports
    where actor_id = p_actor_id and scope = p_scope and scope_key = key_room
      and start_key = key_start and end_date = p_end_date and fingerprint = snap->>'fingerprint'
    for update;
  if found and job.status = 'ready' then
    return jsonb_build_object('status','cached','goodPoints',job.good_points,'weakPoints',job.weak_points);
  end if;
  if found and job.status = 'generating' and job.claimed_at > now_at - interval '2 minutes' then
    return jsonb_build_object('status','pending');
  end if;
  if (select count(*) from public.ai_report_attempts
      where actor_id = p_actor_id and attempted_at > now_at - interval '1 hour') >= 5 then
    return jsonb_build_object('status','rate_limited');
  end if;
  insert into public.ai_report_attempts(actor_id, attempted_at) values (p_actor_id, now_at);
  if found and job.id is not null then
    update public.ai_reports set status = 'generating', claim_token = gen_random_uuid(), claimed_at = now_at,
      good_points = null, weak_points = null where id = job.id returning * into job;
  else
    insert into public.ai_reports(actor_id, scope, room_id, scope_key, start_date, start_key, end_date,
      fingerprint, status, claimed_at)
      values(p_actor_id, p_scope, p_room_id, key_room, p_start_date, key_start, p_end_date,
        snap->>'fingerprint', 'generating', now_at) returning * into job;
  end if;
  return jsonb_build_object('status','claimed','reportId',job.id,'token',job.claim_token,'facts',snap->'facts');
end;
$$;

create function public.finish_ai_report(p_actor_id uuid, p_report_id uuid, p_token uuid,
  p_good_points text, p_weak_points text)
returns jsonb language plpgsql security definer set search_path = pg_catalog, public as $$
declare job public.ai_reports%rowtype; snap jsonb;
begin
  select * into job from public.ai_reports where id = p_report_id and actor_id = p_actor_id for update;
  if not found or job.status <> 'generating' or job.claim_token is distinct from p_token
      or job.claimed_at < clock_timestamp() - interval '2 minutes' then
    return jsonb_build_object('status','pending');
  end if;
  snap := private.ai_report_snapshot(p_actor_id, job.scope, job.room_id, job.start_date, job.end_date);
  if snap is null or snap->>'fingerprint' <> job.fingerprint then
    update public.ai_reports set status = 'failed' where id = job.id;
    return jsonb_build_object('status','pending');
  end if;
  if p_good_points is null or p_weak_points is null
      or char_length(btrim(p_good_points)) not between 1 and 600
      or char_length(btrim(p_weak_points)) not between 1 and 600 then
    return jsonb_build_object('status','pending');
  end if;
  update public.ai_reports set status = 'ready', good_points = btrim(p_good_points),
    weak_points = btrim(p_weak_points) where id = job.id;
  return jsonb_build_object('status','published','goodPoints',btrim(p_good_points),'weakPoints',btrim(p_weak_points));
end;
$$;

create function public.fail_ai_report(p_actor_id uuid, p_report_id uuid, p_token uuid)
returns boolean language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  update public.ai_reports set status = 'failed'
    where id = p_report_id and actor_id = p_actor_id and claim_token = p_token and status = 'generating';
  return found;
end;
$$;

revoke all on function public.claim_ai_report(uuid,text,uuid,date,date),
  public.finish_ai_report(uuid,uuid,uuid,text,text), public.fail_ai_report(uuid,uuid,uuid)
  from public, anon, authenticated;
grant execute on function public.claim_ai_report(uuid,text,uuid,date,date),
  public.finish_ai_report(uuid,uuid,uuid,text,text), public.fail_ai_report(uuid,uuid,uuid)
  to service_role;
commit;
