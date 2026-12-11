// Disposable PGlite integration: never connect this test to a live database.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
const { PGlite } = await import(process.argv[2] ?? '@electric-sql/pglite')
const db = await PGlite.create()
const actor = '123e4567-e89b-42d3-a456-426614174001'
const member = '123e4567-e89b-42d3-a456-426614174002'
const outsider = '123e4567-e89b-42d3-a456-426614174003'
const room = '123e4567-e89b-42d3-a456-426614174011'
const other = '123e4567-e89b-42d3-a456-426614174012'
const entry = '123e4567-e89b-42d3-a456-426614174021'
const source = '123e4567-e89b-42d3-a456-426614174031'
const scalar = async (sql, values) => Object.values((await db.query(sql, values)).rows[0])[0]
const claim = (who, scope, roomId) => scalar('select public.claim_ai_report($1,$2,$3,$4,$5)', [who, scope, roomId, '2026-12-01', '2026-12-31'])
try {
  await db.exec(`create role anon; create role authenticated; create role service_role; create schema auth;
    create table auth.users(id uuid primary key, raw_user_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema auth to authenticated; create publication supabase_realtime;`)
  for (const file of ['001_create_profiles.sql', '002_create_rooms.sql', '003_create_workout_records.sql', '010_create_room_messages.sql', '011_create_room_ai_friend.sql', '012_permanent_workout_deletion.sql', '013_ai_event_retry.sql', '014_ai_reports.sql']) {
    await db.exec(await readFile(new URL(`../migrations/${file}`, import.meta.url), 'utf8'))
  }
  await db.query('insert into auth.users(id) values ($1),($2),($3)', [actor, member, outsider])
  await db.query("insert into rooms(id,name,symbol,color,creator_id) values ($1,'A','💪','peach',$3),($2,'B','💪','peach',$4)", [room, other, actor, outsider])
  await db.query("insert into room_members(room_id,user_id,display_name,role) values ($1,$2,'A','owner'),($1,$3,'B','member'),($4,$5,'C','owner')", [room, actor, member, other, outsider])
  await db.query("insert into workout_entries(id,room_id,workout_date,exercise_id,exercise_name,recording_method,created_by) values ($1,$2,'2026-12-11','x','스쿼트','reps',$3)", [entry, room, actor])
  await db.query("insert into workout_sets(id,entry_id,user_id,set_order,recorded_order,recording_method,reps) values ($1,$2,$3,1,1,'reps',8)", [source, entry, member])
  await db.exec('set role service_role')
  assert.equal((await claim(outsider, 'group', room)).status, 'not_allowed')
  assert.equal((await claim(actor, 'group', null)).status, 'not_allowed')
  const group = await claim(actor, 'group', room)
  assert.equal(group.status, 'claimed')
  assert.equal(Number(group.facts.setCount), 1)
  assert.equal(Number(group.facts.workoutDays), 1)
  assert.equal(Number(group.facts.memberCount), 2)
  assert.equal((await claim(actor, 'group', room)).status, 'pending')
  const published = await scalar('select public.finish_ai_report($1,$2,$3,$4,$5)', [actor, group.reportId, group.token, '잘한 점', '부족한 점'])
  assert.equal(published.status, 'published')
  assert.equal((await claim(actor, 'group', room)).status, 'cached')
  const personal = await claim(actor, 'personal', room)
  assert.equal(personal.status, 'claimed')
  assert.equal(Number(personal.facts.setCount), 0)
  await db.exec('reset role')
  await db.query("update workout_sets set reps=10 where id=$1", [source])
  await db.exec('set role service_role')
  assert.equal((await claim(actor, 'group', room)).status, 'claimed')
  await db.exec('reset role')
  await db.query("insert into room_ai_friends(room_id,enabled_since) values ($1,clock_timestamp()-interval '1 minute')", [room])
  const chatId = await scalar("insert into room_messages(room_id,sender_type,sender_user_id,content) values ($1,'user',$2,'운동 시작') returning id", [room, actor])
  await db.exec('set role service_role')
  const event = await scalar('select public.claim_room_ai_event($1,$2,$3,$4)', [room, 'chat', chatId, actor])
  assert.equal(event.status, 'claimed')
  assert.equal((await scalar('select public.claim_room_ai_event($1,$2,$3,$4)', [room, 'chat', chatId, actor])).status, 'in_progress')
  assert.equal(await scalar('select public.release_room_ai_event($1,$2,$3,$4,$5)', [room, 'chat', chatId, actor, event.claim_token]), true)
  const retried = await scalar('select public.claim_room_ai_event($1,$2,$3,$4)', [room, 'chat', chatId, actor])
  assert.equal(retried.status, 'claimed')
  assert.notEqual(retried.claim_token, event.claim_token)
  assert.equal(await scalar('select public.finish_room_ai_event($1,$2,$3,$4,$5,$6,$7)', [room, 'chat', chatId, actor, '기운 내!', null, event.claim_token]), false)
  assert.equal(await scalar('select public.finish_room_ai_event($1,$2,$3,$4,$5,$6,$7)', [room, 'chat', chatId, actor, '기운 내!', null, retried.claim_token]), true)
  assert.equal((await scalar('select public.claim_room_ai_event($1,$2,$3,$4)', [room, 'chat', chatId, actor])).status, 'duplicate')
  console.log('Disposable PostgreSQL migrations 001/002/003/010/011/012/013/014 and report authorization/dedupe/fingerprint passed.')
} finally { await db.close() }
