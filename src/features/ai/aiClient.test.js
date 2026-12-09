import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import test from 'node:test'
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js'
import { getAiErrorCode, mapAiError, normalizeAiResult } from './aiClientCore.js'

// Replace only the Vite-bound singleton to exercise the actual browser adapter.
const fixture = 'data:text/javascript,export const supabase = {}'
const hook = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '../../lib/supabaseClient.js' && context.parentURL?.endsWith('/aiClient.js')) {
      return { url: fixture, shortCircuit: true }
    }
    return nextResolve(specifier, context)
  },
})
const { supabase } = await import(fixture)
const { testAiConnection } = await import('./aiClient.js').finally(() => hook.deregister())

const success = { data: { success: true, response: '연결되었습니다.' }, error: null }
const sessionResult = (session = { access_token: 'fixture', expires_at: Date.now() / 1000 + 3600 }) => ({ data: { session }, error: null })
const httpError = (status, body) => ({ error: new FunctionsHttpError(new Response(JSON.stringify(body), { status })) })

function mockCalls({ getSession = async () => sessionResult(), refreshSession = async () => sessionResult(), invoke = async () => success } = {}) {
  const calls = []
  supabase.auth = {
    getSession: async () => { calls.push('session'); return getSession() },
    refreshSession: async () => { calls.push('refresh'); return refreshSession() },
  }
  supabase.functions = { invoke: async (...args) => { calls.push('invoke'); return invoke(...args) } }
  return calls
}

test('AI 연결 성공 응답을 정규화한다', () => {
  assert.deepEqual(normalizeAiResult({ success: true, model: 'gemini-3.1-flash-lite', response: '연결되었습니다.' }), {
    success: true,
    model: 'gemini-3.1-flash-lite',
    response: '연결되었습니다.',
  })
})

test('AI 오류 코드를 사용자 메시지로 매핑한다', () => {
  assert.equal(mapAiError({ code: 'quota_exceeded' }), 'API 호출 한도에 도달했어요. 잠시 후 다시 시도해 주세요.')
  assert.equal(mapAiError({ code: 'unauthorized' }), '로그인 세션이 만료되었어요. 다시 로그인해 주세요.')
  assert.equal(mapAiError({ code: 'model_unavailable' }), '현재 AI 모델을 사용할 수 없어요.')
  assert.equal(mapAiError({ code: 'origin_not_allowed' }), '현재 접속 주소에서는 AI 연결을 사용할 수 없어요.')
  assert.equal(mapAiError({ code: 'server_error' }), 'AI 서버에 일시적인 문제가 생겼어요. 잠시 후 다시 시도해 주세요.')
  assert.equal(mapAiError({ code: 'timeout' }), 'AI 응답 시간이 초과되었어요.')
  assert.equal(mapAiError({ code: 'unverified_error' }), 'AI 연결 상태를 확인하지 못했어요. 네트워크 또는 브라우저 보안 설정을 확인해 주세요.')
  assert.equal(mapAiError({ code: 'invalid_ai_response' }), '김제미의 AI 응답을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.')
  assert.equal(mapAiError({ code: 'room_event_not_allowed' }), '김제미가 이 운동방의 기록을 처리할 권한이 없어요.')
  assert.equal(mapAiError({ code: 'not_enabled' }), '김제미가 현재 참여 중이 아니에요.')
})

test('서버 오류 본문과 HTTP 상태에서 안정적인 오류 코드를 추출한다', () => {
  assert.equal(getAiErrorCode({ status: 401, body: { code: 'unauthorized' } }), 'unauthorized')
  assert.equal(getAiErrorCode({ status: 403, body: { code: 'origin_not_allowed' } }), 'origin_not_allowed')
  assert.equal(getAiErrorCode({ status: 429, body: {} }), 'quota_exceeded')
  assert.equal(getAiErrorCode({ status: 502, body: {} }), 'server_error')
  assert.equal(getAiErrorCode({ status: 0, body: null }), 'unverified_error')
  assert.equal(getAiErrorCode({ status: 502, body: { code: 'invalid_ai_response' } }), 'invalid_ai_response')
})

test('근거 없는 403과 읽을 수 없는 응답을 Origin 오류로 단정하지 않는다', () => {
  assert.notEqual(getAiErrorCode({ status: 403, body: { code: 'unknown_code' } }), 'origin_not_allowed')
  assert.equal(getAiErrorCode({ status: 403 }), 'forbidden')
  assert.equal(getAiErrorCode({ error: new TypeError('Failed to fetch') }), 'unverified_error')
})

test('알 수 없는 JSON 코드는 신뢰하지 않고 HTTP 상태로 분류한다', () => {
  assert.equal(getAiErrorCode({ status: 401, body: { code: 'UNAUTHORIZED_INVALID_JWT_FORMAT' } }), 'unauthorized')
  assert.equal(getAiErrorCode({ status: 502, body: { code: 'unauthorized' } }), 'server_error')
  assert.equal(getAiErrorCode({ status: 504 }), 'timeout')
  assert.notEqual(mapAiError({ message: '429' }), mapAiError({ code: 'quota_exceeded' }))
})

test('401 뒤 한 번 갱신하고 재시도 응답의 JSON 오류를 읽는다', async () => {
  const quota = httpError(429, { code: 'quota_exceeded', message: 'raw provider detail' })
  const replies = [httpError(401, { code: 'INVALID_JWT' }), quota]
  const calls = mockCalls({ invoke: async () => replies.shift() })
  assert.deepEqual(await testAiConnection(), { data: null, error: mapAiError({ code: 'quota_exceeded' }) })
  assert.deepEqual(calls, ['session', 'invoke', 'refresh', 'invoke'])
  assert.equal(quota.error.context.bodyUsed, false)
})

test('두 번째 401에서 재시도를 멈추고 재로그인을 안내한다', async () => {
  const calls = mockCalls({ invoke: async () => httpError(401, {}) })
  assert.equal((await testAiConnection()).error, mapAiError({ code: 'session_expired' }))
  assert.deepEqual(calls, ['session', 'invoke', 'refresh', 'invoke'])
})

test('만료된 세션은 첫 호출 전에 갱신한다', async () => {
  const calls = mockCalls({ getSession: async () => sessionResult({ access_token: 'fixture', expires_at: 0 }) })
  assert.equal((await testAiConnection()).error, null)
  assert.deepEqual(calls, ['session', 'refresh', 'invoke'])
})

test('갱신 결과에 유효한 토큰이 없으면 호출하지 않는다', async () => {
  const calls = mockCalls({ getSession: async () => sessionResult(null), refreshSession: async () => sessionResult({}) })
  assert.equal((await testAiConnection()).error, mapAiError({ code: 'session_expired' }))
  assert.deepEqual(calls, ['session', 'refresh'])
})

test('세션 조회 실패 후 갱신까지 실패하면 재로그인을 안내한다', async () => {
  const calls = mockCalls({ getSession: async () => ({ error: new Error('expired') }), refreshSession: async () => { throw new Error('private detail') } })
  assert.equal((await testAiConnection()).error, mapAiError({ code: 'session_expired' }))
  assert.deepEqual(calls, ['session', 'refresh'])
})

test('확정된 오류와 읽을 수 없는 오류를 구분하며 재시도하지 않는다', async () => {
  for (const [code, reply] of [
    ['origin_not_allowed', httpError(403, { code: 'origin_not_allowed' })],
    ['forbidden', { error: new FunctionsHttpError(new Response('not JSON', { status: 403 })) }],
    ['network_error', httpError(502, { code: 'network_error' })],
    ['timeout', { error: new FunctionsFetchError(new DOMException('Aborted', 'AbortError')) }],
    ['gemini_auth_failed', httpError(502, { code: 'gemini_auth_failed' })],
    ['server_error', httpError(500, {})],
    ['unverified_error', { error: new FunctionsFetchError(new TypeError('Failed to fetch')) }],
  ]) {
    const calls = mockCalls({ invoke: async () => reply })
    assert.equal((await testAiConnection()).error, mapAiError({ code }))
    assert.deepEqual(calls, ['session', 'invoke'])
  }
})

test('동시 클릭은 하나의 호출을 공유하며 완료 후에는 새로 호출할 수 있다', async () => {
  const calls = mockCalls()
  const pending = testAiConnection()
  assert.equal(testAiConnection(), pending)
  assert.equal((await pending).error, null)
  assert.equal((await testAiConnection()).error, null)
  assert.deepEqual(calls, ['session', 'invoke', 'session', 'invoke'])
})
