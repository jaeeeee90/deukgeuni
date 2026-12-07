const MODEL = 'gemini-3.1-flash-lite'
const TEST_PROMPT = '득근이 AI 연결 테스트입니다. 연결이 정상적이라면 한국어로 짧게 응답해 주세요.'
const GEMINI_ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`
const ALLOWED_ORIGINS = new Set([
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'https://deukgeuni.vercel.app',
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
  })
  if (!response.ok) return null
  const user = await response.json()
  return user?.id ? user : null
}

function mapGeminiError(status) {
  if (status === 401 || status === 403) return { code: 'gemini_auth_failed', message: 'AI 인증에 실패했어요.' }
  if (status === 404) return { code: 'model_unavailable', message: '현재 AI 모델을 사용할 수 없어요.' }
  if (status === 429) return { code: 'quota_exceeded', message: '무료 API 호출 한도에 도달했어요. 잠시 후 다시 시도해 주세요.' }
  return { code: 'gemini_error', message: 'AI 응답을 받지 못했어요. 잠시 후 다시 시도해 주세요.' }
}

async function callGemini(apiKey) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 12000)
  try {
    const response = await fetch(`${GEMINI_ENDPOINT}?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: TEST_PROMPT }] }],
        generationConfig: { temperature: 0.2, maxOutputTokens: 80 },
      }),
      signal: controller.signal,
    })
    if (!response.ok) return { error: mapGeminiError(response.status) }
    const payload = await response.json()
    const text = payload?.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('').trim()
    if (!text) return { error: { code: 'empty_response', message: 'AI 응답이 비어 있어요.' } }
    return { text }
  } catch (error) {
    if (error?.name === 'AbortError') return { error: { code: 'timeout', message: 'AI 응답 시간이 초과되었어요.' } }
    return { error: { code: 'network_error', message: 'AI 서버에 연결하지 못했어요.' } }
  } finally {
    clearTimeout(timeout)
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders(request) })
  if (request.method !== 'POST') return json(request, { success: false, code: 'method_not_allowed', message: 'POST 요청만 허용됩니다.' }, 405)
  const origin = request.headers.get('origin')
  if (origin && !ALLOWED_ORIGINS.has(origin)) return json(request, { success: false, code: 'origin_not_allowed', message: '허용되지 않은 요청 출처입니다.' }, 403)

  try {
    const user = await verifyUser(request)
    if (!user) return json(request, { success: false, code: 'unauthorized', message: '로그인 세션을 확인해 주세요.' }, 401)
    const apiKey = Deno.env.get('GEMINI_API_KEY')
    if (!apiKey) return json(request, { success: false, code: 'missing_api_key', message: 'AI 연결 설정이 준비되지 않았어요.' }, 500)
    const result = await callGemini(apiKey)
    if (result.error) return json(request, { success: false, ...result.error }, result.error.code === 'quota_exceeded' ? 429 : 502)
    return json(request, { success: true, model: MODEL, response: result.text })
  } catch {
    return json(request, { success: false, code: 'internal_error', message: 'AI 연결 중 문제가 생겼어요.' }, 500)
  }
})
