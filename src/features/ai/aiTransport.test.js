import assert from 'node:assert/strict'
import test from 'node:test'
import { invokeAi } from './aiTransport.js'

test('authenticated session invokes only the narrow function contract', async () => {
  const calls = []
  const client = {
    auth: { getSession: async () => ({ data: { session: { access_token: 'fixture', expires_at: Date.now() / 1000 + 3600 } } }) },
    functions: { invoke: async (name, options) => { calls.push([name, options.body]); return { data: { success: true, status: 'published' }, error: null } } },
  }
  assert.deepEqual(await invokeAi(client, { action: 'chat', roomId: 'room', eventId: 'event' }), { success: true, status: 'published' })
  assert.deepEqual(calls, [['deukgeuni-ai', { action: 'chat', roomId: 'room', eventId: 'event' }]])
})

test('missing session does not call the model function', async () => {
  let invoked = false
  const client = { auth: { getSession: async () => ({ data: { session: null } }), refreshSession: async () => ({ data: { session: null } }) }, functions: { invoke: async () => { invoked = true } } }
  await assert.rejects(invokeAi(client, {}), { code: 'unauthorized' })
  assert.equal(invoked, false)
})

test('HTTP function errors keep only safe server code', async () => {
  const client = {
    auth: { getSession: async () => ({ data: { session: { expires_at: Date.now() / 1000 + 3600 } } }) },
    functions: { invoke: async () => ({ data: null, error: { context: new Response(JSON.stringify({ code: 'quota_exceeded', message: 'private upstream details' }), { status: 429 }) } }) },
  }
  await assert.rejects(invokeAi(client, {}), { code: 'quota_exceeded' })
})
