// Run against a disposable PGlite instance (not against a live project).
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const { PGlite } = await import(process.argv[2] ?? '@electric-sql/pglite')
const db = await PGlite.create()
const owner = '00000000-0000-0000-0000-000000000001'
const member = '00000000-0000-0000-0000-000000000002'
const stranger = '00000000-0000-0000-0000-000000000003'
const room = '00000000-0000-0000-0000-000000000011'
const other = '00000000-0000-0000-0000-000000000012'
const entry = '00000000-0000-0000-0000-000000000021'
const set = '00000000-0000-0000-0000-000000000031'
const chat = '00000000-0000-0000-0000-000000000032'
const foreign = '00000000-0000-0000-0000-000000000033'
const scalar = async (sql, values) => Object.values((await db.query(sql, values)).rows[0])[0]
const as = (user) => db.exec(`reset role; set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false)`)
const service = () => db.exec('reset role; set role service_role')
const toggle = (enabled) => scalar('select public.set_room_ai_friend($1,$2)', [room, enabled])
const claim = (kind, source, actor, roomId = room) => scalar('select public.claim_room_ai_event($1,$2,$3,$4)', [roomId, kind, source, actor])
const finish = (kind, source, actor, record) => scalar('select public.finish_room_ai_event($1,$2,$3,$4,$5,$6)', [room, kind, source, actor, '좋았어!', record])
try {
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
    create table auth.users(id uuid primary key, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to authenticated; create publication supabase_realtime;`)
  for (const file of ['001_create_profiles.sql', '002_create_rooms.sql', '003_create_workout_records.sql', '010_create_room_messages.sql', '011_create_room_ai_friend.sql']) {
    await db.exec(await readFile(new URL(`../migrations/${file}`, import.meta.url), 'utf8'))
  }
  await db.query('insert into auth.users(id) values ($1),($2),($3)', [owner, member, stranger])
  await db.query("insert into rooms(id,name,symbol,color,creator_id) values ($1,'A','💪','peach',$3),($2,'B','💪','peach',$4)", [room, other, owner, stranger])
  await db.query("insert into room_members(room_id,user_id,display_name,role) values ($1,$2,'Owner','owner'),($1,$3,'Member','member'),($4,$5,'Stranger','owner')", [room, owner, member, other, stranger])
  await as(member)
  await assert.rejects(toggle(true), { code: '42501' })
  await as(owner)
  assert.equal(await toggle(true), true)
  const invited = await scalar('select enabled_since from room_ai_friends')
  assert.equal(await toggle(true), true)
  assert.deepEqual(await scalar('select enabled_since from room_ai_friends'), invited)
  await assert.rejects(claim('set', set, owner), { code: '42501' })
  await assert.rejects(db.query("insert into room_messages(room_id,sender_type,sender_user_id,content) values ($1,'ai',$2,'spoof')", [room, owner]), { code: '42501' })
  await db.exec('reset role; select pg_sleep(0.01)')
  await db.query("insert into workout_entries(id,room_id,workout_date,exercise_id,exercise_name,recording_method,created_by) values ($1,$2,current_date,'x','플랭크','duration',$3)", [entry, room, member])
  await db.query("insert into workout_sets(id,entry_id,user_id,set_order,recorded_order,recording_method,duration_seconds) values ($1,$2,$3,1,1,'duration',40)", [set, entry, member])
  await db.query("insert into room_messages(id,room_id,sender_user_id,content) values ($1,$2,$3,'같이 운동하자'),($4,$5,$6,'다른 방 내용')", [chat, room, member, foreign, other, stranger])
  await service()
  assert.equal((await claim('chat', foreign, member)).status, 'not_allowed')
  assert.equal((await claim('chat', chat, stranger)).status, 'not_allowed')
  assert.equal((await claim('set', set, owner)).status, 'not_allowed')
  const event = await claim('set', set, member)
  assert.equal(event.status, 'claimed')
  assert.deepEqual(event.context.set, { exercise: '플랭크', duration_seconds: 40, recording_method: 'duration' })
  assert.doesNotMatch(JSON.stringify(event), /다른 방 내용/)
  assert.equal((await claim('set', set, member)).status, 'duplicate')
  assert.equal(await finish('set', set, member, { duration_seconds: 30 }), true)
  assert.equal(await finish('set', set, member, { duration_seconds: 30 }), false)
  assert.equal((await claim('chat', chat, member)).status, 'claimed')
  await as(owner)
  assert.equal(await toggle(false), false)
  assert.equal(await toggle(true), true)
  await service()
  assert.equal(await finish('chat', chat, member, null), false)
  await as(member)
  assert.deepEqual(await scalar('select virtual_set from room_ai_events'), { duration_seconds: 30 })
  assert.equal(await scalar("select count(*)::int from room_messages where sender_type='ai'"), 1)
  assert.equal(await scalar('select count(*)::int from workout_sets'), 1)
  await as(stranger)
  assert.equal(await scalar('select count(room_id)::int from room_ai_events'), 0)
  assert.equal(await scalar('select count(*)::int from room_ai_friends'), 0)
  console.log('PostgreSQL AI friend integration: owner controls, RLS, cross-room and forged events, duplicates, virtual sets, and removal/reinvite passed.')
} finally { await db.close() }
