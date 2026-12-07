export const AI_FUNCTION_NAME = 'deukgeuni-ai'
export const AI_MODEL = 'gemini-3.1-flash-lite'

export function normalizeAiResult(data) {
  if (!data?.success || typeof data.response !== 'string') return null
  return { success: true, model: data.model ?? AI_MODEL, response: data.response }
}

export function mapAiError(error) {
  const code = error?.code ?? ''
  if (code === 'quota_exceeded' || String(error?.message ?? '').includes('429')) return '무료 API 호출 한도에 도달했어요. 잠시 후 다시 시도해 주세요.'
  if (code === 'unauthorized' || code === 'gemini_auth_failed') return '로그인 세션을 확인한 뒤 다시 시도해 주세요.'
  if (code === 'model_unavailable') return '현재 AI 모델을 사용할 수 없어요.'
  if (code === 'missing_api_key') return 'AI 연결 설정이 준비되지 않았어요.'
  if (code === 'timeout') return 'AI 응답 시간이 초과되었어요.'
  if (code === 'network_error') return 'AI 서버에 연결하지 못했어요.'
  return 'AI 연결 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.'
}
