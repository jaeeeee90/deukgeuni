export const AI_FUNCTION_NAME = 'deukgeuni-ai'
export const AI_MODEL = 'gemini-3.1-flash-lite'

export function normalizeAiResult(data) {
  if (!data?.success || typeof data.response !== 'string') return null
  return { success: true, model: data.model ?? AI_MODEL, response: data.response }
}

const edgeErrorCodes = new Set([
  'method_not_allowed', 'origin_not_allowed', 'missing_api_key', 'quota_exceeded',
  'gemini_auth_failed', 'model_unavailable', 'gemini_error', 'empty_response',
  'timeout', 'network_error', 'internal_error', 'invalid_ai_response',
  'room_event_not_allowed', 'not_enabled',
])

export function getAiErrorCode({ status = 0, body = null, error = null } = {}) {
  if (status === 401) return 'unauthorized'
  if (status === 403) return edgeErrorCodes.has(body?.code) ? body.code : 'forbidden'
  if (status === 408 || status === 504) return 'timeout'
  if (status === 429) return 'quota_exceeded'
  if (edgeErrorCodes.has(body?.code) && body.code !== 'origin_not_allowed') return body.code
  if (status >= 500) return 'server_error'
  const cause = error?.name === 'FunctionsFetchError' ? error.context : error
  if (cause?.name === 'AbortError' || cause?.name === 'TimeoutError') return 'timeout'
  return 'unverified_error'
}

export function mapAiError(error) {
  const code = error?.code ?? getAiErrorCode(error)
  if (code === 'quota_exceeded') return 'API 호출 한도에 도달했어요. 잠시 후 다시 시도해 주세요.'
  if (code === 'unauthorized' || code === 'session_expired') return '로그인 세션이 만료되었어요. 다시 로그인해 주세요.'
  if (code === 'gemini_auth_failed') return 'AI 연결 설정을 확인하지 못했어요. 잠시 후 다시 시도해 주세요.'
  if (code === 'origin_not_allowed') return '현재 접속 주소에서는 AI 연결을 사용할 수 없어요.'
  if (code === 'forbidden') return 'AI 연결 요청이 거부되었어요.'
  if (code === 'model_unavailable') return '현재 AI 모델을 사용할 수 없어요.'
  if (code === 'missing_api_key') return 'AI 연결 설정이 준비되지 않았어요.'
  if (code === 'timeout') return 'AI 응답 시간이 초과되었어요.'
  if (code === 'network_error') return 'AI 서버에 연결하지 못했어요.'
  if (code === 'empty_response') return 'AI 응답이 비어 있어요. 잠시 후 다시 시도해 주세요.'
  if (code === 'method_not_allowed') return 'AI 연결 요청 방식이 올바르지 않아요.'
  if (code === 'server_error' || code === 'gemini_error' || code === 'internal_error') return 'AI 서버에 일시적인 문제가 생겼어요. 잠시 후 다시 시도해 주세요.'
  if (code === 'invalid_ai_response') return '김제미의 AI 응답을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.'
  if (code === 'room_event_not_allowed') return '김제미가 이 운동방의 기록을 처리할 권한이 없어요.'
  if (code === 'not_enabled') return '김제미가 현재 참여 중이 아니에요.'
  if (code === 'unverified_error') return 'AI 연결 상태를 확인하지 못했어요. 네트워크 또는 브라우저 보안 설정을 확인해 주세요.'
  return 'AI 연결 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.'
}
