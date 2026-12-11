import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, readFileSync } from 'node:fs'

const origin = 'https://deukgeuni.vercel.app'
const supabase = 'https://fixture.example'
const actor = '123e4567-e89b-42d3-a456-426614174001'
const roomId = '123e4567-e89b-42d3-a456-426614174002'
const eventId = '00000000-0000-0000-0000-000000000003'
const token = '00000000-0000-0000-0000-000000000004'
let handler
const env = { SUPABASE_URL: supabase, SUPABASE_ANON_KEY: 'public-fixture', SUPABASE_SERVICE_ROLE_KEY: 'server-fixture', OPENAI_API_KEY: 'openai-fixture', AI_ENABLED: 'true' }
globalThis.Deno = { serve: (fn) => { handler = fn }, env: { get: (key) => env[key] } }
await import('./index.ts')

function fixture(t, { status = 'claimed', text = '{"message":"같이 힘내자!","set":{"reps":6}}', kind = 'set', providerStatus = 200, providerThrows = false, finish = true } = {}) {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input)
    if (url.pathname === '/auth/v1/user') { calls.push('auth'); return Response.json({ id: actor }) }
    if (url.pathname.endsWith('/claim_room_ai_event')) {
      calls.push('claim')
      assert.deepEqual(JSON.parse(init.body), { p_room_id: roomId, p_kind: kind, p_source_id: eventId, p_actor_id: actor })
      return Response.json({ status, claim_token: token, context: { event: kind, ...(kind === 'set' ? { set: { exercise: '스쿼트', recording_method: 'reps', reps: 8 } } : { message: '오늘 운동하자!' }) } })
    }
    if (url.hostname === 'api.openai.com') {
      calls.push('openai')
      assert.equal(url.pathname, '/v1/responses')
      assert.equal(init.headers.Authorization, 'Bearer openai-fixture')
      const payload = JSON.parse(init.body)
      assert.equal(payload.model, env.OPENAI_MODEL ?? 'gpt-4.1-mini')
      if (kind === 'set') assert.equal(JSON.parse(payload.input[1].content).set.exercise, '스쿼트')
      if (providerThrows) throw new TypeError('network error')
      return providerStatus === 200 ? Response.json({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text }] }] }) : Response.json({}, { status: providerStatus })
    }
    if (url.pathname.endsWith('/release_room_ai_event')) {
      calls.push('release')
      assert.equal(JSON.parse(init.body).p_claim_token, token)
      return Response.json(true)
    }
    if (url.pathname.endsWith('/finish_room_ai_event')) {
      calls.push('finish')
      const data = JSON.parse(init.body)
      assert.equal(data.p_claim_token, token)
      assert.equal(data.p_message, '같이 힘내자!')
      assert.deepEqual(data.p_set, kind === 'set' ? { reps: 6 } : null)
      return Response.json(finish)
    }
    throw new Error('Unexpected HTTP call')
  })
  const request = new Request(`${supabase}/functions/v1/deukgeuni-ai`, { method: 'POST', headers: { origin, authorization: 'Bearer test-fixture' }, body: JSON.stringify({ action: kind, roomId, eventId }) })
  return { calls, request }
}

test('one set event publishes a virtual record and chat with one model call', async (t) => {
  const { calls, request } = fixture(t)
  const response = await handler(request)
  assert.deepEqual(await response.json(), { success: true, status: 'published' })
  assert.deepEqual(calls, ['auth', 'claim', 'openai', 'finish'])
})

test('chat event publishes a reply without creating a virtual set', async (t) => {
  const { calls, request } = fixture(t, { kind: 'chat', text: '{"message":"같이 힘내자!","set":null}' })
  assert.equal((await handler(request)).status, 200)
  assert.deepEqual(calls, ['auth', 'claim', 'openai', 'finish'])
})

test('duplicates do not reach the model', async (t) => {
  const { calls, request } = fixture(t, { status: 'duplicate' })
  assert.deepEqual(await (await handler(request)).json(), { success: true, status: 'duplicate' })
  assert.deepEqual(calls, ['auth', 'claim'])
})

test('invalid model output never reaches the publish RPC', async (t) => {
  const { calls, request } = fixture(t, { text: '{"message":"좋았어!","set":{"reps":-3}}' })
  assert.equal((await handler(request)).status, 502)
  assert.deepEqual(calls, ['auth', 'claim', 'openai', 'release'])
})

test('AI_ENABLED false prevents claims and provider calls', async (t) => {
  env.AI_ENABLED = 'false'
  t.after(() => { env.AI_ENABLED = 'true' })
  const { calls, request } = fixture(t)
  assert.deepEqual(await (await handler(request)).json(), { success: true, status: 'not_enabled' })
  assert.deepEqual(calls, ['auth'])
})

test('empty body cannot bypass the server-side account quota', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (input) => {
    if (new URL(input).pathname === '/auth/v1/user') return Response.json({ id: actor })
    calls.push(new URL(input).pathname)
    throw new Error('unexpected model or RPC call')
  })
  const request = new Request(`${supabase}/functions/v1/deukgeuni-ai`, { method: 'POST', headers: { origin, authorization: 'Bearer test-fixture' }, body: '{}' })
  assert.deepEqual(await (await handler(request)).json(), { success: false, code: 'invalid_event' })
  assert.deepEqual(calls, [])
})

test('transient upstream 503 retries only once', async (t) => {
  const { calls, request } = fixture(t, { providerStatus: 503 })
  assert.equal((await handler(request)).status, 502)
  assert.deepEqual(calls, ['auth', 'claim', 'openai', 'openai', 'release'])
})

test('upstream 429 never retries', async (t) => {
  const { calls, request } = fixture(t, { providerStatus: 429 })
  assert.equal((await handler(request)).status, 429)
  assert.deepEqual(calls, ['auth', 'claim', 'openai', 'release'])
})

test('network failure retries once and returns safe error', async (t) => {
  const { calls, request } = fixture(t, { providerThrows: true })
  assert.equal((await handler(request)).status, 502)
  assert.deepEqual(calls, ['auth', 'claim', 'openai', 'openai', 'release'])
})

test('finish rejection does not claim publication', async (t) => {
  const { request } = fixture(t, { finish: false })
  assert.deepEqual(await (await handler(request)).json(), { success: true, status: 'no_longer_active' })
})

test('migration fences renewed claims and enforces account quotas', () => {
  const path = new URL('../../migrations/013_ai_event_retry.sql', import.meta.url)
  const sql = existsSync(path) ? readFileSync(path, 'utf8') : ''
  assert.match(sql, /claim_token uuid/)
  assert.match(sql, /p_claim_token uuid/)
  assert.match(sql, /'in_progress'/)
  assert.match(sql, /'duplicate'/)
  assert.match(sql, /room_ai_account_usage/)
  assert.match(sql, /for update/)
  assert.match(sql, /message_id is not null/)
  assert.match(sql, /create function public\.release_room_ai_event/)
  assert.match(sql, /perform 1 from public\.room_messages[\s\S]*for key share/)
  assert.match(sql, /grant execute .*service_role/s)
})

test('report action validates server claim before calling OpenAI and returns two sections', async (t) => {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input)
    if (url.pathname === '/auth/v1/user') return Response.json({ id: actor })
    if (url.pathname.endsWith('/claim_ai_report')) {
      calls.push('claim')
      assert.equal(JSON.parse(init.body).p_actor_id, actor)
      return Response.json({ status: 'claimed', reportId: roomId, token, facts: { scope: 'group', workoutDays: 2, setCount: 4 } })
    }
    if (url.hostname === 'api.openai.com') {
      calls.push('openai')
      assert.equal(JSON.parse(init.body).text.format.name, 'workout_report')
      return Response.json({ status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: '{"goodPoints":"2일 운동했어요.","weakPoints":"기록이 적어요."}' }] }] })
    }
    if (url.pathname.endsWith('/finish_ai_report')) { calls.push('finish'); return Response.json({ status: 'published', goodPoints: '2일 운동했어요.', weakPoints: '기록이 적어요.' }) }
    throw new Error('Unexpected HTTP call')
  })
  const body = { action: 'report', scope: 'group', roomId, startDate: null, endDate: '2026-12-12' }
  const request = new Request(`${supabase}/functions/v1/deukgeuni-ai`, { method: 'POST', headers: { origin, authorization: 'Bearer test-fixture' }, body: JSON.stringify(body) })
  assert.deepEqual(await (await handler(request)).json(), { success: true, status: 'published', goodPoints: '2일 운동했어요.', weakPoints: '기록이 적어요.' })
  assert.deepEqual(calls, ['claim', 'openai', 'finish'])
})
