-- Run against a disposable/local DB after migration 013, as a privileged SQL role.
-- Uses an existing active room/member profile. All fixture changes roll back.
begin;
do $$
declare
  v_room uuid;
  v_actor uuid;
  v_source uuid;
  v_other uuid;
  first_claim jsonb;
  renewed jsonb;
  result jsonb;
  published boolean;
begin
  select m.room_id, m.user_id into v_room, v_actor
    from public.room_members m join public.rooms r on r.id = m.room_id
    where m.status = 'active' and r.deleted_at is null
      and (select count(*) from public.room_ai_events e where e.room_id = m.room_id
        and e.claimed_at > clock_timestamp() - interval '1 minute') < 10
    limit 1;
  if v_room is null then raise exception 'fixture needs one active, non-rate-limited room member'; end if;
  delete from public.room_ai_account_usage where actor_id = v_actor;
  insert into public.room_ai_friends (room_id, enabled_since)
    values (v_room, clock_timestamp() - interval '1 minute')
    on conflict (room_id) do update set enabled_since = excluded.enabled_since;
  insert into public.room_messages (room_id, sender_type, sender_user_id, content)
    values (v_room, 'user', v_actor, 'AI retry test') returning id into v_source;
  first_claim := public.claim_room_ai_event(v_room, 'chat', v_source, v_actor);
  if first_claim->>'status' <> 'claimed' then raise exception 'first claim: %', first_claim; end if;
  result := public.claim_room_ai_event(v_room, 'chat', v_source, v_actor);
  if result->>'status' <> 'in_progress' then raise exception 'lease must exclude concurrent claim: %', result; end if;
  if not public.release_room_ai_event(v_room, 'chat', v_source, v_actor, (first_claim->>'claim_token')::uuid) then
    raise exception 'failed claim was not released';
  end if;
  renewed := public.claim_room_ai_event(v_room, 'chat', v_source, v_actor);
  if renewed->>'status' <> 'claimed' or renewed->>'claim_token' = first_claim->>'claim_token' then
    raise exception 'released lease must rotate token: %', renewed;
  end if;
  update public.room_ai_events set claimed_at = clock_timestamp() - interval '3 minutes'
    where kind = 'chat' and source_id = v_source;
  result := public.claim_room_ai_event(v_room, 'chat', v_source, v_actor);
  if result->>'status' <> 'claimed' or result->>'claim_token' = renewed->>'claim_token' then
    raise exception 'expired lease must rotate token: %', result;
  end if;
  if public.release_room_ai_event(v_room, 'chat', v_source, v_actor, (renewed->>'claim_token')::uuid) then
    raise exception 'superseded lease released newer claim';
  end if;
  published := public.finish_room_ai_event(v_room, 'chat', v_source, v_actor, 'old', null, (first_claim->>'claim_token')::uuid);
  if published then raise exception 'superseded lease published'; end if;
  published := public.finish_room_ai_event(v_room, 'chat', v_source, v_actor, '새 응답', null, (result->>'claim_token')::uuid);
  if not published then raise exception 'current lease did not publish'; end if;
  result := public.claim_room_ai_event(v_room, 'chat', v_source, v_actor);
  if result->>'status' <> 'duplicate' then raise exception 'published event not deduplicated: %', result; end if;
  if (select count(*) from public.room_messages where id = (
    select message_id from public.room_ai_events where kind = 'chat' and source_id = v_source)) <> 1 then
    raise exception 'finish did not store exactly one message';
  end if;

  insert into public.room_messages (room_id, sender_type, sender_user_id, content)
    values (v_room, 'user', v_actor, 'deleted source test') returning id into v_other;
  result := public.claim_room_ai_event(v_room, 'chat', v_other, v_actor);
  if result->>'status' <> 'claimed' then raise exception 'deleted source fixture could not claim: %', result; end if;
  delete from public.room_messages where id = v_other;
  published := public.finish_room_ai_event(v_room, 'chat', v_other, v_actor, 'should not publish', null, (result->>'claim_token')::uuid);
  if published then raise exception 'deleted source was published'; end if;

  insert into public.room_ai_account_usage (actor_id, window_kind, window_start, attempts)
    values (v_actor, 'minute', date_trunc('minute', clock_timestamp()), 12)
    on conflict (actor_id, window_kind, window_start) do update set attempts = 12;
  insert into public.room_messages (room_id, sender_type, sender_user_id, content)
    values (v_room, 'user', v_actor, 'quota test') returning id into v_other;
  result := public.claim_room_ai_event(v_room, 'chat', v_other, v_actor);
  if result->>'status' <> 'rate_limited' then raise exception 'account quota bypassed: %', result; end if;
  if exists (select 1 from public.room_ai_events where kind = 'chat' and source_id = v_other) then
    raise exception 'rate-limited claim persisted';
  end if;
end $$;
rollback;
