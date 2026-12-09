import { supabase } from '../../lib/supabaseClient.js'
import { AI_FUNCTION_NAME, AI_MODEL, getAiErrorCode, mapAiError, normalizeAiResult } from './aiClientCore.js'

export { AI_MODEL, mapAiError, normalizeAiResult }

let inFlightRequest = null
const SESSION_REFRESH_BUFFER_MS = 60_000
const FUNCTION_TIMEOUT_MS = 20_000

function isUsableSession(session, buffer = 0) {
  return typeof session?.access_token === 'string' && Boolean(session.access_token.trim()) &&
    Number.isFinite(session.expires_at) && session.expires_at * 1000 > Date.now() + buffer
}

async function readSession(method) {
  try {
    const { data, error } = await supabase.auth[method]()
    return error ? null : data?.session
  } catch {
    return null
  }
}

async function readFunctionError(error) {
  const response = error?.context
  if (!['FunctionsHttpError', 'FunctionsRelayError'].includes(error?.name) || typeof response?.status !== 'number') {
    return { code: getAiErrorCode({ error }), retryAuth: false }
  }

  let body
  try {
    body = await response.clone().json()
  } catch {
    // A readable status is still useful if the body is not JSON.
    body = null
  }
  return {
    code: getAiErrorCode({ status: response.status, body }),
    retryAuth: error.name === 'FunctionsHttpError' && response.status === 401,
  }
}

async function invokeOnce() {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), FUNCTION_TIMEOUT_MS)
  try {
    const { data, error } = await supabase.functions.invoke(AI_FUNCTION_NAME, { body: {}, signal: controller.signal })
    if (error) {
      const failure = await readFunctionError(error)
      if (controller.signal.aborted) return { code: 'timeout' }
      return failure
    }
    return { data }
  } catch (error) {
    return { code: controller.signal.aborted ? 'timeout' : getAiErrorCode({ error }) }
  } finally {
    clearTimeout(timer)
  }
}

async function invokeWithSession() {
  const session = await readSession('getSession')
  if (!isUsableSession(session, SESSION_REFRESH_BUFFER_MS)) {
    if (!isUsableSession(await readSession('refreshSession'))) return { code: 'session_expired' }
  }

  const firstAttempt = await invokeOnce()
  if (!firstAttempt.retryAuth) return firstAttempt
  if (!isUsableSession(await readSession('refreshSession'))) return { code: 'session_expired' }
  return invokeOnce()
}

export function testAiConnection() {
  if (inFlightRequest) return inFlightRequest
  inFlightRequest = (async () => {
    if (!supabase) return { data: null, error: 'AI 연결 설정이 준비되지 않았어요.' }
    const { data, code } = await invokeWithSession()
    if (code) return { data: null, error: mapAiError({ code }) }
    const result = normalizeAiResult(data)
    if (!result) return { data: null, error: mapAiError({ code: getAiErrorCode({ body: data }) }) }
    return { data: result, error: null }
  })().finally(() => {
    inFlightRequest = null
  })
  return inFlightRequest
}
