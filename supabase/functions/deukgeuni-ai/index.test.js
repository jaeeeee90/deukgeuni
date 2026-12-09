import assert from 'node:assert/strict'
import test from 'node:test'

const origin = 'https://deukgeuni.vercel.app'
const supabase = 'https://fixture.example'
const actor = '00000000-0000-0000-0000-000000000001'
const roomId = '00000000-0000-0000-0000-000000000002'
const eventId = '00000000-0000-0000-0000-000000000003'
let handler
const env = { SUPABASE_URL: supabase, SUPABASE_ANON_KEY: 'public-fixture', SUPABASE_SERVICE_ROLE_KEY: 'server-fixture', GEMINI_API_KEY: 'gemini-fixture' }
globalThis.Deno = { serve: (fn) => { handler = fn }, env: { get: (key) => env[key] } }
await import('./index.ts')

function fixture(t, { status = 'claimed', text = '{"message":"같이 힘내자!","set":{"reps":6}}', kind = 'set' } = {}) {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = new URL(input)
    if (url.pathname === '/auth/v1/user') { calls.push('auth'); return Response.json({ id: actor }) }
    if (url.pathname.endsWith('/claim_room_ai_event')) {
      calls.push('claim')
      assert.deepEqual(JSON.parse(init.body), { p_room_id: roomId, p_kind: kind, p_source_id: eventId, p_actor_id: actor })
      return Response.json({ status, context: { event: kind, ...(kind === 'set' ? { set: { exercise: '스쿼트', recording_method: 'reps', reps: 8 } } : { message: '오늘 운동하자!' }) } })
    }
    if (url.hostname === 'generativelanguage.googleapis.com') {
      calls.push('gemini')
      assert.match(url.pathname, /gemini-3\.1-flash-lite:generateContent$/)
      const prompt = JSON.parse(init.body)
      if (kind === 'set') assert.equal(JSON.parse(prompt.contents[0].parts[0].text).set.exercise, '스쿼트')
      return Response.json({ candidates: [{ content: { parts: [{ text }] } }] })
    }
    if (url.pathname.endsWith('/finish_room_ai_event')) {
      calls.push('finish')
      const data = JSON.parse(init.body)
      assert.equal(data.p_message, '같이 힘내자!')
      assert.deepEqual(data.p_set, kind === 'set' ? { reps: 6 } : null)
      return Response.json(true)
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
  assert.deepEqual(calls, ['auth', 'claim', 'gemini', 'finish'])
})

test('chat event publishes a reply without creating a virtual set', async (t) => {
  const { calls, request } = fixture(t, { kind: 'chat', text: '{"message":"같이 힘내자!"}' })
  assert.equal((await handler(request)).status, 200)
  assert.deepEqual(calls, ['auth', 'claim', 'gemini', 'finish'])
})

test('duplicates do not reach the model', async (t) => {
  const { calls, request } = fixture(t, { status: 'duplicate' })
  assert.deepEqual(await (await handler(request)).json(), { success: true, status: 'duplicate' })
  assert.deepEqual(calls, ['auth', 'claim'])
})

test('invalid model output never reaches the publish RPC', async (t) => {
  const { calls, request } = fixture(t, { text: '{"message":"좋았어!","set":{"reps":-3}}' })
  assert.equal((await handler(request)).status, 502)
  assert.deepEqual(calls, ['auth', 'claim', 'gemini'])
})
