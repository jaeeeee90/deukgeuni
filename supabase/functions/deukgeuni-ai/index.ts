import { buildAiFriendRequest, parseAiFriendEvent, parseAiFriendReply } from './aiFriend.js'
import { handleReport, parseReportRequest } from './report.js'

const DEFAULT_MODEL = 'gpt-4.1-mini'
const OPENAI_ENDPOINT = 'https://api.openai.com/v1/responses'
const ALLOWED_ORIGINS = new Set([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'https://deukgeuni.vercel.app',
  'https://deukgeuni-cotin6d34-jaepilla90-3491.vercel.app',
  'https://deukgeuni-52uqt7iix-jaepilla90-3491.vercel.app',
])

function corsHeaders(request) {
  const origin = request.headers.get('origin')
  const allowedOrigin = origin && ALLOWED_ORIGINS.has(origin) ? origin : origin ? '' : '*'
  return {
    ...(allowedOrigin ? { 'Access-Control-Allow-Origin': allowedOrigin } : {}),
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Content-Type': 'application/json; charset=utf-8',
    Vary: 'Origin',
  }
}

function json(request, body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders(request) })
}

function bearerToken(request) {
  const value = request.headers.get('authorization') ?? ''
  return value.startsWith('Bearer ') ? value.slice(7).trim() : ''
}

async function verifyUser(request) {
  const token = bearerToken(request)
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const publishableKey = Deno.env.get('SUPABASE_ANON_KEY') ?? Deno.env.get('SUPABASE_PUBLISHABLE_KEY')
  if (!token || !supabaseUrl || !publishableKey) return null
  const response = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: publishableKey, Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(4000),
  })
  if (!response.ok) return null
  const user = await response.json()
  return user?.id ? user : null
}

function mapOpenAiError(status) {
  if (status === 401 || status === 403) return { code: 'openai_auth_failed', message: 'AI 인증에 실패했어요.' }
  if (status === 404) return { code: 'model_unavailable', message: '현재 AI 모델을 사용할 수 없어요.' }
  if (status === 429) return { code: 'quota_exceeded', message: 'AI 호출 한도에 도달했어요. 잠시 후 다시 시도해 주세요.' }
  return { code: 'openai_error', message: 'AI 응답을 받지 못했어요. 잠시 후 다시 시도해 주세요.' }
}

async function callOpenAi(apiKey, model, payload) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 20000)
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const response = await fetch(OPENAI_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
          body: JSON.stringify({ model, ...payload }),
          signal: controller.signal,
        })
        if (!response.ok) {
          if (attempt === 0 && [500, 502, 503, 504].includes(response.status)) continue
          return { error: mapOpenAiError(response.status) }
        }
        const generated = await response.json()
        const text = generated?.status === 'completed' && generated.output?.filter((item) => item.type === 'message')
          .flatMap((item) => item.content ?? []).filter((part) => part.type === 'output_text').map((part) => part.text ?? '').join('').trim()
        if (!text) return { error: { code: 'empty_response', message: 'AI 응답이 비어 있어요.' } }
        return { text }
      } catch (error) {
        if (controller.signal.aborted) return { error: { code: 'timeout', message: 'AI 응답 시간이 초과되었어요.' } }
        if (attempt === 1) return { error: { code: 'network_error', message: 'AI 서버에 연결하지 못했어요.' } }
      }
    }
  } finally {
    clearTimeout(timeout)
  }
}

async function roomRpc(name, params) {
  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) throw new Error('room_rpc_not_configured')
  const response = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
    signal: AbortSignal.timeout(5000),
  })
  if (!response.ok) throw new Error('room_rpc_failed')
  return response.json()
}

async function handleRoomEvent(request, event, actorId) {
  const params = { p_room_id: event.roomId, p_kind: event.kind, p_source_id: event.eventId, p_actor_id: actorId }
  if (Deno.env.get('AI_ENABLED') === 'false') return json(request, { success: true, status: 'not_enabled' })
  const apiKey = Deno.env.get('OPENAI_API_KEY')
  if (!apiKey) return json(request, { success: false, code: 'missing_api_key' }, 500)
  const claim = await roomRpc('claim_room_ai_event', params)
  if (claim?.status === 'not_allowed') return json(request, { success: false, code: 'room_event_not_allowed' }, 403)
  if (claim?.status === 'rate_limited') return json(request, { success: false, code: 'quota_exceeded' }, 429)
  if (['not_enabled', 'duplicate', 'stale', 'in_progress'].includes(claim?.status)) return json(request, { success: true, status: claim.status })
  if (claim?.status !== 'claimed' || !claim.context || !claim.claim_token) throw new Error('room_claim_invalid')
  const release = async () => {
    // A failed release leaves the bounded DB lease to expire; never mask the original failure.
    try { await roomRpc('release_room_ai_event', { ...params, p_claim_token: claim.claim_token }) } catch { /* lease expires */ }
  }
  const result = await callOpenAi(apiKey, Deno.env.get('OPENAI_MODEL') || DEFAULT_MODEL, buildAiFriendRequest(claim.context))
  if (result.error) {
    await release()
    return json(request, { success: false, ...result.error }, result.error.code === 'quota_exceeded' ? 429 : 502)
  }
  const reply = parseAiFriendReply(result.text, claim.context.set?.recording_method)
  if (!reply || (event.kind === 'set' && !reply.set)) {
    await release()
    return json(request, { success: false, code: 'invalid_ai_response' }, 502)
  }
  const published = await roomRpc('finish_room_ai_event', { ...params, p_claim_token: claim.claim_token, p_message: reply.message, p_set: reply.set })
  return json(request, { success: true, status: published ? 'published' : 'no_longer_active' })
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(request) })
  if (request.method !== 'POST') return json(request, { success: false, code: 'method_not_allowed', message: 'POST 요청만 허용됩니다.' }, 405)
  const origin = request.headers.get('origin')
  if (origin && !ALLOWED_ORIGINS.has(origin)) return json(request, { success: false, code: 'origin_not_allowed', message: '허용되지 않은 요청 출처입니다.' }, 403)

  try {
    const user = await verifyUser(request)
    if (!user) return json(request, { success: false, code: 'unauthorized', message: '로그인 세션을 확인해 주세요.' }, 401)
    const rawBody = await request.text()
    if (rawBody.length > 1024) return json(request, { success: false, code: 'invalid_event' }, 400)
    let body
    try { body = rawBody ? JSON.parse(rawBody) : {} } catch { return json(request, { success: false, code: 'invalid_event' }, 400) }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return json(request, { success: false, code: 'invalid_event' }, 400)
    if (body.action === 'report') {
      if (!parseReportRequest(body)) return json(request, { success: false, code: 'invalid_report' }, 400)
      if (Deno.env.get('AI_ENABLED') === 'false') return json(request, { success: false, code: 'ai_disabled' }, 503)
      const apiKey = Deno.env.get('OPENAI_API_KEY')
      if (!apiKey) return json(request, { success: false, code: 'missing_api_key' }, 500)
      try {
        const result = await handleReport(body, user.id, {
          rpc: roomRpc,
          generate: (payload) => callOpenAi(apiKey, Deno.env.get('OPENAI_MODEL') || DEFAULT_MODEL, payload),
        })
        return json(request, { success: true, ...result })
      } catch (error) {
        if (error?.message === 'report_not_allowed') return json(request, { success: false, code: 'report_not_allowed' }, 403)
        if (error?.message === 'report_rate_limited') return json(request, { success: false, code: 'quota_exceeded' }, 429)
        return json(request, { success: false, code: 'report_generation_failed' }, 502)
      }
    }
    const event = parseAiFriendEvent(body)
    if (!event) return json(request, { success: false, code: 'invalid_event' }, 400)
    return await handleRoomEvent(request, event, user.id)
  } catch {
    return json(request, { success: false, code: 'internal_error', message: 'AI 연결 중 문제가 생겼어요.' }, 500)
  }
})
